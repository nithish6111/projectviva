"""ProjectViva Flask app. Run: python app.py  (first: python init_db.py, then python create_trainer.py).
Trainer pages need a trainer login (auth.py). Student pages are reached by their session link and stay public."""
import hashlib
import hmac
import json
import logging
import os
import secrets
import socket
import sys
import time
from datetime import date, datetime, timezone
from urllib.parse import urlencode

from dotenv import load_dotenv

load_dotenv()  # reads .env so llm.py / github_reader.py can use os.getenv

from flask import Flask, abort, flash, jsonify, redirect, render_template, request, url_for  # noqa: E402

import auth  # noqa: E402  (trainer login, logout, login_required, CSRF)
import github_reader  # noqa: E402
import llm  # noqa: E402
import project_reader  # noqa: E402  (understand the repo first, then ask about it)
import trainer_extra  # noqa: E402  (misconceptions, leaderboard, question review, institute)
from student_extra import bp as student_extra_bp  # noqa: E402  (Trace the flow + Practice mode)
from auth import login_required  # noqa: E402
from models import SKILL_AREAS, Batch, Question, Student, VivaSession, db, ensure_columns, finalize_session  # noqa: E402
from skill_tips import REVISE_TIPS, TRAINING_RECS  # noqa: E402

BASE = os.path.dirname(os.path.abspath(__file__))
log = logging.getLogger("projectviva")
AI_DOWN = "Could not reach the AI right now, please try again"


# ---------- Live mode helpers (read-only; no model changes) ----------
# The DB has no "finished at" column, so remember the moment a viva was finished by this process.
# Older sessions use created_at instead. Resets on server restart.
FINISHED_AT = {}

# Whole-viva timer: one limit for all questions together, counted from the moment question 1 is first shown.
VIVA_SECONDS = 600
VIVA_GRACE = 15   # an answer that arrives up to this many seconds after the limit is still marked
PLAN_CACHE = {}  # (batch_id, round) -> generated training plan (see trainer_plan)


def lan_ip(default):
    """This machine's LAN IP, so a phone on the same Wi-Fi can reach us. The UDP 'connect'
    sends no packet; it only makes the OS pick the outgoing interface. Falls back to the request host."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("10.255.255.255", 1))
        return sock.getsockname()[0]
    except OSError:
        return default
    finally:
        sock.close()


def live_payload(batch, round_no):
    """Scores only: per student per skill %, overall, finished flag + time, and batch averages.
    Never includes code, questions or answers."""
    sums = {r: {a: [] for a in SKILL_AREAS} for r in (1, 2)}
    students = []
    for st in batch.students:
        done = {s.round_no: s for s in st.sessions if s.status == "done"}
        for r, s in done.items():
            if r in sums:
                for a, v in s.skill_pcts().items():
                    if v is not None:
                        sums[r][a].append(v)
        sel = done.get(round_no)
        finished_at = None
        if sel:
            ts = FINISHED_AT.get(sel.id) or (sel.created_at.replace(tzinfo=timezone.utc).timestamp() if sel.created_at else None)
            finished_at = ts and time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts))
        students.append({
            "id": st.id, "name": st.name, "finished": bool(sel), "finished_at": finished_at,
            "overall": sel.overall() if sel else None,
            "pcts": sel.skill_pcts() if sel else {a: None for a in SKILL_AREAS},
            "r1": done[1].overall() if 1 in done else None, "r2": done[2].overall() if 2 in done else None,
            "report": f"/student/report/{sel.id}" if sel else None,
        })
    avg = {r: {a: (round(sum(v) / len(v)) if v else None) for a, v in sums[r].items()} for r in (1, 2)}
    mean = lambda d: (round(sum(x for x in d.values() if x is not None) / len([x for x in d.values() if x is not None]))
                      if any(x is not None for x in d.values()) else None)
    sel_avg = avg[round_no]
    weakest = sorted((a for a in SKILL_AREAS if sel_avg[a] is not None), key=lambda a: sel_avg[a])[:3]
    delta = {a: (avg[2][a] - avg[1][a]) if avg[1][a] is not None and avg[2][a] is not None else None
             for a in SKILL_AREAS}
    return {"batch": batch.name, "round": round_no, "areas": SKILL_AREAS, "students": students,
            "finished_count": sum(1 for s in students if s["finished"]), "total": len(students),
            "avg": sel_avg, "overall_avg": {"1": mean(avg[1]), "2": mean(avg[2])},
            "chart": {"r1": [avg[1][a] for a in SKILL_AREAS], "r2": [avg[2][a] for a in SKILL_AREAS]},
            "delta": delta,
            "weaknesses": [{"area": a, "pct": sel_avg[a], "rec": TRAINING_RECS[a]} for a in weakest]}


def secret_key(debug):
    """SECRET_KEY from .env. Missing (or the placeholder) -> stop with a clear message, except in debug,
    where a random key is used for this run only (logins and card QR codes reset on restart)."""
    key = os.getenv("SECRET_KEY", "").strip()
    if key and key != "change-me":
        return key
    if not debug:
        sys.exit("ERROR: SECRET_KEY is missing. Put a long random SECRET_KEY in .env "
                 "(make one with: python -c \"import secrets; print(secrets.token_hex(32))\").")
    print("WARNING: no SECRET_KEY in .env. Using a random one for this debug run only.", file=sys.stderr)
    return secrets.token_hex(32)


def bootstrap_trainer():
    """On a host with no shell, TRAINER_EMAIL + TRAINER_PASSWORD (+ TRAINER_NAME) create the first trainer
    at start-up if that email has no account yet. Nothing happens when they are unset."""
    from werkzeug.security import generate_password_hash
    from models import Trainer
    email = (os.getenv("TRAINER_EMAIL") or "").strip().lower()
    password = os.getenv("TRAINER_PASSWORD") or ""
    if not email or len(password) < 8 or Trainer.query.filter_by(email=email).first():
        return
    name = " ".join((os.getenv("TRAINER_NAME") or "Trainer").split())[:80]
    db.session.add(Trainer(name=name, email=email, password_hash=generate_password_hash(password)))
    db.session.commit()
    print(f"Trainer account created for {email} from TRAINER_EMAIL.", file=sys.stderr)


def create_app(db_uri=None, debug=False):
    app = Flask(__name__)
    app.config["SECRET_KEY"] = secret_key(debug)
    # DB_PATH lets a host keep the database on a persistent disk (e.g. Render: /var/data/projectviva.db).
    app.config["SQLALCHEMY_DATABASE_URI"] = db_uri or "sqlite:///" + (os.getenv("DB_PATH") or os.path.join(BASE, "projectviva.db"))
    # Session cookie: not readable by JavaScript, not sent on cross-site POSTs. Trainer logins last 12 hours.
    app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", PERMANENT_SESSION_LIFETIME=12 * 3600)
    db.init_app(app)
    with app.app_context():
        db.create_all()  # makes any missing tables (the trainer table too) on first run
        ensure_columns()  # adds newer columns (project summary, question feature) to an existing database
        if db_uri is None:
            bootstrap_trainer()
    if not llm.has_key():
        print("WARNING: no AI key in .env (GEMINI_API_KEY, or LLM_PROVIDER=openai + OPENAI_API_KEY). "
              "Vivas cannot start until one is set.", file=sys.stderr)

    @app.template_filter("band")
    def band(pct):
        """Colour band for a percentage: red < 50, amber 50-69, green >= 70."""
        if pct is None:
            return "none"
        return "red" if pct < 50 else "amber" if pct < 70 else "green"

    @app.context_processor
    def inject():
        return {"SKILL_AREAS": SKILL_AREAS, "AI_READY": llm.has_key()}

    def ai_error(status=503, **page):
        """Friendly 'please try again' page (templates/ai_error.html). Never shows invented scores."""
        page.setdefault("title", AI_DOWN)
        return render_template("ai_error.html", **page), status

    @app.errorhandler(500)
    def server_error(exc):
        log.exception("unhandled error: %s", exc)
        return ai_error(500, title="Something went wrong on our side", message="Please try again in a moment.",
                        retry_url=request.full_path.rstrip("?") if request.method == "GET" else url_for("index"),
                        back_url=url_for("index"), back_label="Home")

    # ---------- landing ----------
    @app.route("/")
    def index():
        # Live numbers for the landing page (read-only): counters + a small heatmap teaser made from the
        # first 6 students of the first batch, Round 1. The landing is public, so names are hidden (Student 1..6).
        stats = {"students": Student.query.count(),
                 "vivas": VivaSession.query.filter_by(status="done").count(),
                 "areas": len(SKILL_AREAS)}
        batch = Batch.query.order_by(Batch.id).first()
        teaser = []
        if batch:
            for st in batch.students[:6]:
                r1 = next((s for s in st.sessions if s.round_no == 1 and s.status == "done"), None)
                if r1:
                    teaser.append({"name": f"Student {len(teaser) + 1}", "pcts": r1.skill_pcts()})
        # Before/after story for the landing: batch average per area, Round 1 vs Round 2.
        story = {a: {1: [], 2: []} for a in SKILL_AREAS}
        if batch:
            for st in batch.students:
                for s in st.sessions:
                    if s.status == "done" and s.round_no in (1, 2):
                        for a, v in s.skill_pcts().items():
                            if v is not None:
                                story[a][s.round_no].append(v)
        story = {a: {r: (round(sum(v) / len(v)) if v else None) for r, v in d.items()} for a, d in story.items()}
        return render_template("index.html", stats=stats, teaser=teaser, teaser_batch=batch, story=story)

    # ---------- student: start ----------
    @app.route("/student/start", methods=["GET", "POST"])
    def student_start():
        batches = Batch.query.order_by(Batch.name).all()
        if request.method == "GET":
            # Live mode: the QR code links here with ?batch=...&round=... to pre-fill the form.
            pre = {}
            if request.args.get("batch", "").strip():
                pre["batch"] = request.args["batch"].strip()[:80]
            if request.args.get("round") in ("1", "2"):
                pre["round_no"] = request.args["round"]
            return render_template("student_start.html", batches=batches, form=pre)
        form = request.form
        name, batch_name = form.get("name", "").strip(), form.get("batch", "").strip()
        repo, round_no = form.get("repo_url", "").strip(), int(form.get("round_no", 1) or 1)
        error = None
        if not (name and batch_name and repo):
            error = "Please fill in name, batch and repo URL."
        elif not form.get("consent"):
            error = "Please tick the consent box to continue."
        else:
            try:
                github_reader.parse_repo_url(repo)
            except github_reader.GitHubError as exc:
                error = str(exc)
        if error:
            flash(error, "error")
            return render_template("student_start.html", batches=batches, form=form), 400

        # Two AI calls (project_reader): 1) understand the project from its tree/README/manifests, 2) read the files
        # it chose and write 5 questions about its features. Any failure: nothing is saved, Retry re-sends the form.
        retry = {"retry_url": url_for("student_start"), "retry_method": "post",
                 "retry_fields": {"name": name, "batch": batch_name, "repo_url": repo, "round_no": round_no, "consent": "on"},
                 "back_url": url_for("student_start"), "back_label": "Change details"}
        try:
            project, questions = project_reader.start_viva(repo)
        except github_reader.GitHubError as exc:
            return ai_error(title="Could not read that repo from GitHub right now",
                            message=f"{exc}. Check the repo is public, then press Retry.", **retry)
        except llm.AIError:
            return ai_error(message="Your code was read fine, but the AI did not answer in time. Nothing was saved.", **retry)
        source = "ai"

        batch = Batch.query.filter_by(name=batch_name).first() or Batch(name=batch_name)
        student = Student.query.filter_by(name=name, batch=batch).first() if batch.id else None
        if not student:
            student = Student(name=name, batch=batch)
        sess = VivaSession(student=student, repo_url=repo, round_no=round_no if round_no in (1, 2) else 1,
                           source=source, consent=True, project_json=json.dumps(project),   # summary only, no code
                           time_limit=VIVA_SECONDS)
        for i, q in enumerate(questions):
            sess.questions.append(Question(idx=i, text=q["question"], file=q["file"], skill_area=q["skill_area"],
                                           feature=q.get("feature"), text_tanglish=q.get("question_tanglish")))
        # Trainer must-ask (trainer_extra): one trainer-written question goes LAST; none saved -> nothing changes.
        extra = trainer_extra.must_ask_for(batch)
        if extra:
            sess.questions.append(Question(idx=len(sess.questions), text=extra["text"], file=trainer_extra.TRAINER_FILE,
                                           skill_area=extra["skill_area"]))
        db.session.add(sess)
        db.session.commit()
        return redirect(url_for("student_viva", session_id=sess.id))

    # ---------- student: viva (one question at a time) ----------
    def get_session(session_id):
        sess = db.session.get(VivaSession, session_id)
        if not sess:
            abort(404)
        return sess

    def seconds_left(sess):
        """Seconds left on the whole-viva timer (may be negative), or None for an untimed (older) session."""
        if not sess.time_limit or not sess.started_at:
            return None
        return sess.time_limit - (datetime.utcnow() - sess.started_at).total_seconds()

    def finish_session(sess):
        finalize_session(sess)
        FINISHED_AT[sess.id] = time.time()               # live dashboard: "just finished"
        return redirect(url_for("student_report", session_id=sess.id))

    def time_up(sess):
        """Time ran out: every question not answered yet counts as blank (score 0, no AI call); then finish."""
        for q in sess.questions[sess.current_index:]:
            if q.score is None:
                q.score, q.reason, q.follow_up, q.follow_up_tanglish = 0, "Time ran out before this was answered.", None, None
            elif q.follow_up and not q.follow_up_answer:
                q.follow_up_answer = "(no answer, time ran out)"
        sess.current_index = len(sess.questions)
        return finish_session(sess)

    @app.route("/student/viva/<session_id>")
    def student_viva(session_id):
        sess = get_session(session_id)
        if sess.status == "done" or sess.current_index >= len(sess.questions):
            return redirect(url_for("student_report", session_id=sess.id))
        if sess.time_limit and not sess.started_at:      # the clock starts when question 1 is first shown
            sess.started_at = datetime.utcnow()
            db.session.commit()
        left = seconds_left(sess)
        if left is not None and left <= 0:               # refresh / back after the limit: no new time
            return time_up(sess)
        q = sess.questions[sess.current_index]
        # A follow-up is pending when the question was scored low and not yet answered.
        pending_follow = bool(q.follow_up) and not q.follow_up_answer and q.score is not None
        return render_template("viva.html", sess=sess, q=q, total=len(sess.questions),
                               pending_follow=pending_follow, seconds_left=None if left is None else int(left))

    @app.route("/student/viva/<session_id>/answer", methods=["POST"])
    def student_answer(session_id):
        sess = get_session(session_id)
        if sess.status == "done" or sess.current_index >= len(sess.questions):
            return redirect(url_for("student_report", session_id=sess.id))
        q = sess.questions[sess.current_index]
        text = request.form.get("answer", "").strip()[:2000]
        left = seconds_left(sess)
        if left is not None and (left < -VIVA_GRACE or (left <= 0 and not text)):
            return time_up(sess)                         # too late (or blank at the end): no AI call
        if q.score is not None and q.follow_up and not q.follow_up_answer:
            q.follow_up_answer = text or "(no answer)"      # answering the adaptive follow-up
        elif q.score is None:
            try:
                result = llm.score_answer({"question": q.text, "file": q.file, "skill_area": q.skill_area,
                                           "feature": q.feature}, text, sess.project())
            except llm.AIError:
                # Nothing is saved; Retry re-sends the same answer so the student does not retype it.
                return ai_error(message="Your answer is kept. Press Retry to send it again.",
                                retry_url=url_for("student_answer", session_id=sess.id), retry_method="post",
                                retry_fields={"answer": text},
                                back_url=url_for("student_viva", session_id=sess.id), back_label="Back to the question")
            q.answer, q.score, q.reason, q.follow_up = text, result["score"], result["reason"], result["follow_up"]
            q.model_answer = result.get("model_answer")
            q.follow_up_tanglish = result.get("follow_up_tanglish")
            if q.follow_up and not (left is not None and left <= 0):   # stay on this question for the follow-up
                db.session.commit()
                return redirect(url_for("student_viva", session_id=sess.id))
            flash(f"Score {q.score}/5: {q.reason}", "info")
        if left is not None and left <= 0:               # marked within the grace; the rest are blank
            return time_up(sess)
        sess.current_index += 1
        db.session.commit()
        if sess.current_index >= len(sess.questions):
            return finish_session(sess)
        return redirect(url_for("student_viva", session_id=sess.id))

    # ---------- student: report ----------
    @app.route("/student/report/<session_id>")
    def student_report(session_id):
        sess = get_session(session_id)
        pcts = sess.skill_pcts()
        assessed = {a: v for a, v in pcts.items() if v is not None}
        weak = sorted((a for a, v in assessed.items() if v < 60), key=lambda a: assessed[a])
        order = weak + [a for a in sorted(assessed, key=assessed.get) if a not in weak]
        tips = [{"area": a, "tip": REVISE_TIPS[a]} for a in order[:3]]
        return render_template("report.html", sess=sess, pcts=pcts, assessed=assessed,
                               weak=weak, tips=tips, overall=sess.overall())

    # ---------- Placement readiness card + public verify page ----------
    # The QR on the card links to /verify/<code>. The code is a short HMAC of the session id signed with
    # SECRET_KEY, so nobody can invent one and nothing extra is stored (no DB change). Finished sessions only.
    def verify_code(session_id):
        key = app.config["SECRET_KEY"].encode()
        return hmac.new(key, session_id.encode(), hashlib.sha256).hexdigest()[:12]

    def session_for_code(code):
        """Find the finished session a code belongs to (a scan over finished sessions is fine at this size)."""
        for s in VivaSession.query.filter_by(status="done"):
            if hmac.compare_digest(verify_code(s.id), code):
                return s
        return None

    def card_summary(sess):
        """Scores + top strength + area to improve, shared by the card and the verify page."""
        pcts = sess.skill_pcts()
        assessed = {a: v for a, v in pcts.items() if v is not None}
        ranked = sorted(assessed, key=assessed.get)          # lowest first
        return {"pcts": pcts, "assessed": assessed, "overall": sess.overall(),
                "strength": (ranked[-1], assessed[ranked[-1]]) if ranked else None,
                "improve": (ranked[0], assessed[ranked[0]]) if ranked else None}

    @app.route("/student/card/<session_id>")
    def student_card(session_id):
        sess = get_session(session_id)
        if sess.status != "done":                            # only finished sessions get a card
            return redirect(url_for("student_viva", session_id=sess.id))
        code = verify_code(sess.id)
        return render_template("card.html", sess=sess, code=code,
                               verify_url=url_for("verify", code=code, _external=True), **card_summary(sess))

    @app.route("/verify/<code>")
    def verify(code):
        sess = session_for_code(code)
        if not sess:
            return render_template("verify.html", sess=None), 404
        return render_template("verify.html", sess=sess, **card_summary(sess))

    # ---------- Progress over time: one student, Round 1 -> Round 2 (-> Round N) ----------
    @app.route("/student/progress/<int:student_id>")
    def student_progress(student_id):
        st = db.session.get(Student, student_id) or abort(404)
        done = {}                                            # round_no -> newest finished session
        for s in st.sessions:
            if s.status == "done" and (s.round_no not in done or (s.created_at or 0) >= (done[s.round_no].created_at or 0)):
                done[s.round_no] = s
        rounds = sorted(done)
        rows = []
        for a in SKILL_AREAS:
            vals = [done[r].skill_pcts()[a] for r in rounds]
            seen = [v for v in vals if v is not None]
            # Change = last assessed round minus first assessed round (needs two data points).
            rows.append({"area": a, "vals": vals, "first": seen[0] if seen else None, "last": seen[-1] if seen else None,
                         "delta": (seen[-1] - seen[0]) if len(seen) >= 2 else None})
        gains = [r for r in rows if r["delta"] is not None and r["delta"] > 0]
        best = max(gains, key=lambda r: r["delta"]) if gains else None
        latest = [(r["area"], r["vals"][-1]) for r in rows if rounds and r["vals"][-1] is not None]
        todo = min(latest, key=lambda x: x[1]) if latest else None
        overall = [done[r].overall() for r in rounds]
        return render_template("progress.html", student=st, done=done, rounds=rounds, rows=rows, best=best, todo=todo,
                               overall=overall, chart={"rounds": [f"Round {r}" for r in rounds],
                                                       "series": [{"area": r["area"], "data": r["vals"]} for r in rows]})

    # ---------- trainer ----------
    @app.route("/trainer")
    @login_required
    def trainer():
        return render_template("trainer.html", batches=Batch.query.order_by(Batch.name).all())

    @app.route("/trainer/batches/new", methods=["POST"])
    @login_required
    def trainer_new_batch():
        """'New batch' form on /trainer. Name: 3-80 characters, unique (case-insensitive)."""
        name = " ".join(request.form.get("name", "").split())[:80]
        if len(name) < 3:
            flash("Batch name needs at least 3 characters.", "error")
        elif Batch.query.filter(db.func.lower(Batch.name) == name.lower()).first():
            flash(f"A batch called {name} already exists.", "error")
        else:
            batch = Batch(name=name)
            db.session.add(batch)
            db.session.commit()
            flash(f"Batch {name} created. Share the student link so they can join.", "info")
            return redirect(url_for("trainer_batch", batch_id=batch.id))
        return redirect(url_for("trainer"))

    @app.route("/trainer/batch/<int:batch_id>")
    @login_required
    def trainer_batch(batch_id):
        batch = db.session.get(Batch, batch_id) or abort(404)
        round_no = 2 if request.args.get("round") == "2" else 1
        rows, sums = [], {r: {a: [] for a in SKILL_AREAS} for r in (1, 2)}
        for st in batch.students:
            by_round = {s.round_no: s for s in st.sessions if s.status == "done"}
            for r, s in by_round.items():
                if r in sums:
                    for a, v in s.skill_pcts().items():
                        if v is not None:
                            sums[r][a].append(v)
            sel = by_round.get(round_no)
            rows.append({"student": st, "sessions": by_round,
                         "pcts": sel.skill_pcts() if sel else {a: None for a in SKILL_AREAS},
                         "overall": sel.overall() if sel else None})
        avg = {r: {a: (round(sum(v) / len(v)) if v else None) for a, v in sums[r].items()} for r in (1, 2)}
        sel_avg = avg[round_no]
        weakest = sorted((a for a in SKILL_AREAS if sel_avg[a] is not None), key=lambda a: sel_avg[a])[:3]
        weaknesses = [{"area": a, "pct": sel_avg[a], "rec": TRAINING_RECS[a]} for a in weakest]
        delta = {a: (avg[2][a] - avg[1][a]) if avg[1][a] is not None and avg[2][a] is not None else None
                 for a in SKILL_AREAS}
        chart = {"labels": SKILL_AREAS, "r1": [avg[1][a] for a in SKILL_AREAS],
                 "r2": [avg[2][a] for a in SKILL_AREAS]}
        return render_template("batch.html", batch=batch, rows=rows, avg=avg, sel_avg=sel_avg,
                               weaknesses=weaknesses, delta=delta, chart=chart, round_no=round_no,
                               has_r2=any(v is not None for v in avg[2].values()),
                               join=join_info(batch, round_no))

    # ---------- Training plan (Top 3 weaknesses -> a ready-to-run session) ----------
    # Kept in memory per batch + round so re-opening is instant (only AI-built plans are kept). The key includes
    # the weak areas and their %, so if scores change (Live mode) the plan is rebuilt. Resets on restart.
    # Extra minutes around each area's lab: teaching time before it and the check questions after it.
    TEACH_MIN, CHECK_MIN, OPEN_MIN, CLOSE_MIN = 15, 10, 10, 10

    @app.route("/trainer/batch/<int:batch_id>/plan")
    @login_required
    def trainer_plan(batch_id):
        batch = db.session.get(Batch, batch_id) or abort(404)
        round_no = 2 if request.args.get("round") == "2" else 1
        data = live_payload(batch, round_no)
        weak = [{"area": w["area"], "pct": w["pct"], "total": data["finished_count"],
                 "below50": sum(1 for s in data["students"] if s["finished"] and s["pcts"][w["area"]] is not None
                                and s["pcts"][w["area"]] < 50)} for w in data["weaknesses"]]
        key = (batch.id, round_no)
        sig = [(w["area"], w["pct"], w["below50"]) for w in weak]
        hit = PLAN_CACHE.get(key)
        back = url_for("trainer_batch", batch_id=batch.id, round=round_no)
        if not weak:                                  # no finished vivas in this round yet -> nothing to plan
            return render_template("ai_error.html", title="No scores to plan from yet",
                                   message=f"A training plan is built from the 3 weakest areas of Round {round_no}. "
                                           "It appears once students finish their vivas.",
                                   retry_url=url_for("trainer_plan", batch_id=batch.id, round=round_no),
                                   back_url=back, back_label="Back to the batch")
        if not hit or hit["sig"] != sig or request.args.get("regenerate"):
            try:
                plan = llm.generate_training_plan(batch.name, weak)
            except llm.AIError:
                return ai_error(retry_url=url_for("trainer_plan", batch_id=batch.id, round=round_no, regenerate=1),
                                back_url=back, back_label="Back to the batch")
            hit = PLAN_CACHE[key] = {"sig": sig, "plan": plan, "source": "ai", "made": date.today()}
        plan = hit["plan"]
        # Agenda: welcome, then teach + lab + check per area, then wrap-up. Total is computed from these,
        # so the header and the timeline always agree (the model's own "duration_minutes" is ignored).
        agenda, t = [{"title": "Welcome and goal of the session", "minutes": OPEN_MIN, "start": 0}], OPEN_MIN
        for a in plan["areas"]:
            for label, mins in (("Teach", TEACH_MIN), ("Lab", a["hands_on"]["minutes"]), ("Check", CHECK_MIN)):
                agenda.append({"title": f"{a['skill_area']}: {label}", "minutes": mins, "start": t, "area": a["skill_area"]})
                t += mins
        agenda.append({"title": "Wrap-up and Round 2 briefing", "minutes": CLOSE_MIN, "start": t})
        total = t + CLOSE_MIN
        by_area = {w["area"]: w for w in weak}
        return render_template("plan.html", batch=batch, round_no=round_no, plan=plan, source=hit["source"],
                               made=hit["made"], agenda=agenda, total=total, by_area=by_area)

    # ---------- Live mode ----------
    def join_info(batch, round_no):
        """Where a judge's phone should go: http://<LAN IP>:<port>/student/start?batch=..&round=.."""
        host, _, port = request.host.partition(":")
        ip = lan_ip(host)
        port = port or request.environ.get("SERVER_PORT", "80")
        url = f"http://{ip}:{port}/student/start?" + urlencode({"batch": batch.name, "round": round_no})
        # Bound to loopback only -> phones cannot connect; the dashboard shows a hint.
        return {"url": url, "reachable": os.getenv("HOST", "127.0.0.1") not in ("127.0.0.1", "localhost")}

    @app.route("/api/batch/<int:batch_id>/live")
    @login_required
    def batch_live(batch_id):
        batch = db.session.get(Batch, batch_id) or abort(404)
        resp = jsonify(live_payload(batch, 2 if request.args.get("round") == "2" else 1))
        resp.headers["Cache-Control"] = "no-store"
        return resp

    app.register_blueprint(auth.bp)           # /trainer/login, /trainer/logout
    app.register_blueprint(student_extra_bp)  # /student/trace/<id>, /student/practice/<id>
    app.register_blueprint(trainer_extra.bp)  # /trainer/institute, /trainer/batch/<id>/{misconceptions,leaderboard,review}
    check_trainer_routes(app)
    return app


def check_trainer_routes(app):
    """Safety net: refuse to start if any /trainer or /api route forgot @login_required."""
    open_ok = {"auth.login", "auth.logout"}
    for rule in app.url_map.iter_rules():
        if rule.rule.startswith(("/trainer", "/api/")) and rule.endpoint not in open_ok:
            if not getattr(app.view_functions[rule.endpoint], "login_required", False):
                raise RuntimeError(f"{rule.rule} is a trainer route without @login_required")


# `python app.py` runs in debug mode (auto reload). Imported by a real server (e.g. waitress/gunicorn), it is not,
# and then a SECRET_KEY in .env is required. FLASK_DEBUG=0 turns debug off for `python app.py` too.
DEBUG = os.getenv("FLASK_DEBUG", "1" if __name__ == "__main__" else "0") == "1"
app = create_app(debug=DEBUG)

if __name__ == "__main__":
    # HOST=0.0.0.0 lets phones on the same Wi-Fi open the Live mode QR link (default: this PC only).
    app.run(debug=DEBUG, host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "5000")))
