"""Trainer extras (Flask Blueprint): misconception finder, improvement leaderboard, question review
(+ must-ask questions) and the institute view. Registered in app.py with one import + one register line.
Reads the DB only; trainer decisions live in data/review_<batch_id>.json (gitignored).
Every route needs a trainer login (@login_required). Only real stored answers, questions and rounds are used:
with no data yet, the pages show an empty state. The one AI call (grouping misconceptions) has an 8s timeout
and a strict JSON check; if it fails the page says so and offers Retry, it never invents clusters."""
import hashlib
import json
import logging
import os
import re
import threading
import uuid

from flask import Blueprint, abort, flash, redirect, render_template, request, url_for

import llm
import prompts_trainer
from auth import login_required
from models import SKILL_AREAS, Batch, db

bp = Blueprint("trainer_x", __name__)
log = logging.getLogger("trainer_x")
DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
_lock = threading.Lock()
LOW_SCORE = 2            # answers scored <= 2 feed the misconception finder
TRAINER_FILE = "Trainer question"   # `file` label stored on must-ask questions
MIS_CACHE = {}           # (batch_id, round, signature) -> AI clusters (kept in memory, resets on restart)
SHORT = {"Authentication": "Auth", "Code Structure": "Structure", "Deployment": "Deploy"}


# ---------- shared helpers ----------
def get_batch(batch_id):
    return db.session.get(Batch, batch_id) or abort(404)


def round_arg(default=1):
    return {"1": 1, "2": 2}.get(request.args.get("round"), default)


def mean(vals):
    vals = [v for v in vals if v is not None]
    return round(sum(vals) / len(vals)) if vals else None


def student_rows(batch):
    """One row per student: finished sessions by round, per-area % and overall per round."""
    rows = []
    for st in batch.students:
        done = {s.round_no: s for s in st.sessions if s.status == "done"}
        rows.append({"id": st.id, "name": st.name, "sess": done,
                     "pcts": {r: s.skill_pcts() for r, s in done.items()},
                     "ov": {r: s.overall() for r, s in done.items()}})
    return rows


def area_avgs(rows, rnd):
    return {a: mean([r["pcts"][rnd][a] for r in rows if rnd in r["pcts"]]) for a in SKILL_AREAS}


def quote(text, n=140):
    text = re.sub(r"\s+", " ", text or "").strip()
    return text if len(text) <= n else text[:n - 1].rstrip() + "…"


# ---------- (2) misconception finder ----------
def low_answers(batch, rnd):
    """Real low-scoring answers of this round (score <= 2, non-empty)."""
    out = []
    for st in batch.students:
        for s in st.sessions:
            if s.round_no != rnd:
                continue
            for q in s.questions:
                if q.score is not None and q.score <= LOW_SCORE and (q.answer or "").strip():
                    out.append({"id": len(out) + 1, "student": st.name, "area": q.skill_area,
                                "q": q.text, "a": q.answer.strip()})
    return out


def ai_clusters(batch, rnd, answers):
    """Ask the model to group real answers. Counts and names come from our ids, never from the model.
    -> list of clusters. Raises llm.AIError on any problem (the page then offers Retry)."""
    sig = tuple(sorted((a["id"], a["area"], len(a["a"])) for a in answers))
    key = (batch.id, rnd, sig)
    if key in MIS_CACHE:
        return MIS_CACHE[key]
    try:
        data = llm.parse_json(llm.call_llm(prompts_trainer.build_misconception_prompt(batch.name, answers)))
        by_id, areas, seen, out = {a["id"]: a for a in answers}, {a.lower(): a for a in SKILL_AREAS}, set(), []
        for c in (data.get("clusters") if isinstance(data, dict) else None) or []:
            area = areas.get(str(c.get("skill_area", "")).strip().lower())
            ids = [i for i in c.get("answer_ids", []) if isinstance(i, int) and i in by_id and i not in seen]
            claim, fix = str(c.get("claim", "")).strip(), str(c.get("fix", "")).strip()
            if not (area and claim and fix and ids):
                continue
            seen.update(ids)
            out.append(make_cluster(area, claim, fix, [by_id[i] for i in ids], True))
        if not out:
            raise ValueError("no valid clusters")
        MIS_CACHE[key] = out
        return out
    except Exception as exc:                   # no key, timeout, bad JSON -> the page shows Retry
        log.warning("misconception clustering failed: %s", exc)
        raise llm.AIError("misconceptions") from exc


def make_cluster(area, claim, fix, answers, real=True):
    """One named misconception: how many students hold it, who, and up to 2 real quoted answers."""
    names = sorted({a["student"] for a in answers})
    ex = [{"text": quote(a["a"]), "real": True} for a in answers[:2]]
    return {"area": area, "claim": claim, "fix": fix, "count": len(names), "students": names,
            "examples": ex, "real": real}


def build_clusters(batch, rnd):
    """-> (clusters, n_answers). Empty list when there are no low answers yet. Raises llm.AIError."""
    answers = low_answers(batch, rnd)
    if not answers:
        return [], 0
    clusters = list(ai_clusters(batch, rnd, answers))
    clusters.sort(key=lambda c: (-c["count"], c["area"]))
    return clusters, len(answers)


@bp.route("/trainer/batch/<int:batch_id>/misconceptions")
@login_required
def misconceptions(batch_id):
    batch = get_batch(batch_id)
    rnd = round_arg()
    rows = student_rows(batch)
    total = sum(1 for r in rows if rnd in r["sess"])
    try:
        clusters, n_answers = build_clusters(batch, rnd)
        failed = False
    except llm.AIError:
        clusters, n_answers, failed = [], len(low_answers(batch, rnd)), True
    area_counts = {}
    for c in clusters:
        area_counts[c["area"]] = area_counts.get(c["area"], 0) + c["count"]
    return render_template("misconceptions.html", batch=batch, round_no=rnd, clusters=clusters, failed=failed,
                           n_answers=n_answers, total=total, area_counts=area_counts)


# ---------- (6) improvement leaderboard + badges ----------
BADGES = [
    ("climber", "Biggest climber", "Largest overall gain, Round 1 to Round 2", "trending-up"),
    ("auth", "Auth builder", "Biggest Authentication gain (at least +15)", "lock"),
    ("security", "Security fixer", "Biggest Security gain (at least +15)", "shield"),
    ("allround", "All-rounder", "70% or more in all 8 skill areas in Round 2", "target"),
    ("steady", "Steady climber", "At least +10 in every skill area", "layers"),
]


def leaderboard_data(rows):
    both = [r for r in rows if 1 in r["ov"] and 2 in r["ov"]]
    for r in both:
        r["delta"] = r["ov"][2] - r["ov"][1]
        r["ad"] = {a: (r["pcts"][2][a] - r["pcts"][1][a]) if r["pcts"][1][a] is not None and r["pcts"][2][a] is not None
                   else None for a in SKILL_AREAS}
        r["badges"] = []
    ranked = sorted((r for r in both if r["delta"] > 0), key=lambda r: (-r["delta"], -r["ov"][2], r["name"]))
    for i, r in enumerate(ranked):
        r["rank"] = i + 1

    def top(area):
        c = [r for r in ranked if r["ad"][area] is not None and r["ad"][area] >= 15]
        return max(c, key=lambda r: r["ad"][area]) if c else None
    if ranked:
        ranked[0]["badges"].append("climber")
    for key, area in (("auth", "Authentication"), ("security", "Security")):
        w = top(area)
        if w:
            w["badges"].append(key)
    for r in ranked:
        if all(v is not None and v >= 70 for v in r["pcts"][2].values()):
            r["badges"].append("allround")
        if all(d is not None and d >= 10 for d in r["ad"].values()):
            r["badges"].append("steady")
    avg1, avg2 = area_avgs(both, 1), area_avgs(both, 2)
    areas = sorted(({"area": a, "r1": avg1[a], "r2": avg2[a], "delta": avg2[a] - avg1[a]}
                    for a in SKILL_AREAS if avg1[a] is not None and avg2[a] is not None),
                   key=lambda x: -x["delta"])
    earned = {k: [r for r in ranked if k in r["badges"]] for k, *_ in BADGES}
    return {"ranked": ranked, "n_both": len(both), "areas": areas, "earned": earned}


@bp.route("/trainer/batch/<int:batch_id>/leaderboard")
@login_required
def leaderboard(batch_id):
    batch = get_batch(batch_id)
    data = leaderboard_data(student_rows(batch))
    ranked = data["ranked"]
    return render_template("leaderboard.html", batch=batch, round_no=2, podium=ranked[:3], rest=ranked[3:10],
                           badge_defs=BADGES, **data)


# ---------- (7) question review + must-ask ----------
def review_path(batch_id):
    return os.path.join(DATA_DIR, f"review_{int(batch_id)}.json")


def load_review(batch_id):
    try:
        with open(review_path(batch_id), encoding="utf-8") as fh:
            d = json.load(fh)
    except (OSError, ValueError):
        d = {}
    items, must = d.get("items"), d.get("must_ask")
    return {"items": items if isinstance(items, dict) else {}, "must_ask": must if isinstance(must, list) else []}


def save_review(batch_id, data):
    with _lock:
        os.makedirs(DATA_DIR, exist_ok=True)
        tmp = review_path(batch_id) + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=1, ensure_ascii=False)
        os.replace(tmp, review_path(batch_id))


def qkey(file, text):
    return hashlib.sha1(f"{file}|{text.strip()}".encode("utf-8")).hexdigest()[:10]


def batch_questions(batch):
    """Distinct questions really asked in this batch, with their score spread (0-5) and the trainer's review.
    Empty list until students have taken a viva."""
    groups = {}
    for st in batch.students:
        for s in st.sessions:
            for q in s.questions:
                if q.file == TRAINER_FILE:
                    continue
                g = groups.setdefault((q.file, q.text.strip()), {"file": q.file, "text": q.text.strip(),
                                                                 "area": q.skill_area, "scores": []})
                if q.score is not None:
                    g["scores"].append(q.score)
    items = []
    for g in groups.values():
        sc = g["scores"]
        g.update(n=len(sc), lo=min(sc) if sc else None, hi=max(sc) if sc else None,
                 avg=round(sum(sc) / len(sc), 1) if sc else None)
        items.append(g)
    items.sort(key=lambda g: (-g["n"], g["area"], g["file"]))
    saved = load_review(batch.id)["items"]
    for g in items:
        g["key"] = qkey(g["file"], g["text"])
        s = saved.get(g["key"], {})
        g.update(status=s.get("status", "pending"), reason=s.get("reason", ""), difficulty=s.get("difficulty", ""),
                 shown=s.get("text") or g["text"], edited=bool(s.get("text")))
    return items[:60]


def reviewed_pct(batch):
    """Share of this batch's questions the trainer has approved, flagged or edited (0-100)."""
    items = batch_questions(batch)
    done = sum(1 for g in items if g["status"] != "pending" or g["edited"])
    return round(100 * done / len(items)) if items else 0


def must_ask_for(batch):
    """The must-ask question to put LAST in the next viva of this batch, or None. Rotates through the list."""
    if not batch or not batch.id:
        return None
    lst = load_review(batch.id)["must_ask"]
    lst = [m for m in lst if m.get("text") and m.get("skill_area") in SKILL_AREAS]
    if not lst:
        return None
    return lst[sum(len(s.sessions) for s in batch.students) % len(lst)]


@bp.app_template_global("tx_reviewed_pct")
def tx_reviewed_pct(batch):
    try:
        return reviewed_pct(batch)
    except Exception as exc:                    # a chip must never break the dashboard
        log.warning("review chip failed: %s", exc)
        return None


@bp.route("/trainer/batch/<int:batch_id>/review")
@login_required
def review(batch_id):
    batch = get_batch(batch_id)
    items = batch_questions(batch)
    rev = load_review(batch.id)
    done = sum(1 for g in items if g["status"] != "pending" or g["edited"])
    return render_template("review.html", batch=batch, round_no=2, items=items, must_ask=rev["must_ask"],
                           done=done, pct=round(100 * done / len(items)) if items else 0)


@bp.route("/trainer/batch/<int:batch_id>/review/item", methods=["POST"])
@login_required
def review_item(batch_id):
    batch = get_batch(batch_id)
    key, action = request.form.get("key", ""), request.form.get("action", "")
    items = batch_questions(batch)
    if not any(g["key"] == key for g in items) or action not in ("approve", "flag", "edit", "difficulty", "reset"):
        abort(400)
    rev = load_review(batch.id)
    cur = rev["items"].setdefault(key, {})
    if action == "approve":
        cur.update(status="approved", reason="")
    elif action == "flag":
        reason = request.form.get("reason", "").strip()[:200]
        if not reason:
            flash("Add a short reason when flagging a question.", "error")
            return redirect(url_for("trainer_x.review", batch_id=batch.id) + "#q-" + key)
        cur.update(status="flagged", reason=reason)
    elif action == "edit":
        text = request.form.get("text", "").strip()[:400]
        if len(text) < 10:
            flash("The reworded question is too short.", "error")
            return redirect(url_for("trainer_x.review", batch_id=batch.id) + "#q-" + key)
        cur["text"] = text
        cur["status"] = cur.get("status") if cur.get("status") in ("approved", "flagged") else "approved"
        diff = request.form.get("difficulty", "")
        if diff in ("easy", "medium", "hard"):
            cur["difficulty"] = diff
    elif action == "difficulty":
        diff = request.form.get("difficulty", "")
        if diff not in ("", "easy", "medium", "hard"):
            abort(400)
        cur["difficulty"] = diff
    else:                                        # reset
        rev["items"].pop(key, None)
    save_review(batch.id, rev)
    return redirect(url_for("trainer_x.review", batch_id=batch.id) + "#q-" + key)


@bp.route("/trainer/batch/<int:batch_id>/review/must-ask", methods=["POST"])
@login_required
def review_must_ask(batch_id):
    batch = get_batch(batch_id)
    text, area = request.form.get("text", "").strip()[:300], request.form.get("skill_area", "")
    rev = load_review(batch.id)
    if area not in SKILL_AREAS or len(text) < 10:
        flash("Write the question (10+ characters) and pick a skill area.", "error")
    elif len(rev["must_ask"]) >= 3:
        flash("A batch can have up to 3 must-ask questions. Remove one first.", "error")
    else:
        rev["must_ask"].append({"id": uuid.uuid4().hex[:8], "text": text, "skill_area": area})
        save_review(batch.id, rev)
        flash("Must-ask question added. New vivas in this batch end with it.", "info")
    return redirect(url_for("trainer_x.review", batch_id=batch.id) + "#must-ask")


@bp.route("/trainer/batch/<int:batch_id>/review/must-ask/<mid>/delete", methods=["POST"])
@login_required
def review_must_ask_delete(batch_id, mid):
    batch = get_batch(batch_id)
    rev = load_review(batch.id)
    rev["must_ask"] = [m for m in rev["must_ask"] if m.get("id") != mid]
    save_review(batch.id, rev)
    return redirect(url_for("trainer_x.review", batch_id=batch.id) + "#must-ask")


# ---------- (8) institute view ----------
def batch_summary(batch):
    rows = student_rows(batch)
    s = {"batch": batch, "n": len(rows), "r": {}}
    for rnd in (1, 2):
        done = [r for r in rows if rnd in r["pcts"]]
        areas = area_avgs(rows, rnd)
        s["r"][rnd] = {"n": len(done), "areas": areas, "overall": mean(list(areas.values()))}
    o1, o2 = s["r"][1]["overall"], s["r"][2]["overall"]
    s["delta"] = o2 - o1 if o1 is not None and o2 is not None else None
    return s


@bp.route("/trainer/institute")
@login_required
def institute():
    sums = [batch_summary(b) for b in Batch.query.order_by(Batch.name).all()]
    has_r2 = any(s["r"][2]["n"] for s in sums)
    rnd = round_arg(2 if has_r2 else 1)
    # Institute-wide area average for the chosen round, weighted by students per batch.
    wt = {}
    for a in SKILL_AREAS:
        pairs = [(s["r"][rnd]["areas"][a], s["r"][rnd]["n"]) for s in sums if s["r"][rnd]["areas"][a] is not None]
        tot = sum(n for _, n in pairs)
        wt[a] = round(sum(v * n for v, n in pairs) / tot) if tot else None
    seen = {a: v for a, v in wt.items() if v is not None}
    weakest = min(seen, key=seen.get) if seen else None
    gains = [s for s in sums if s["delta"] is not None]
    best = max(gains, key=lambda s: s["delta"]) if gains else None
    chart = {"labels": [s["batch"].name for s in sums], "r1": [s["r"][1]["overall"] for s in sums],
             "r2": [s["r"][2]["overall"] for s in sums]}
    return render_template("institute.html", sums=sums, round_no=rnd, chart=chart, wt=wt, weakest=weakest,
                           best=best, has_r2=has_r2, short=SHORT, total_students=sum(s["n"] for s in sums))


# ---------- trainer home (/trainer): KPI row, batch cards, recent activity ----------
def ago(dt, now):
    s = max(0, int((now - dt).total_seconds()))
    for unit, n in (("d", 86400), ("h", 3600), ("min", 60)):
        if s >= n:
            return f"{s // n} {unit} ago"
    return "just now"


@bp.app_template_global("tx_home")
def tx_home(batches):
    """Numbers for the trainer home page, from finished vivas only (no extra queries per card)."""
    from datetime import datetime, timedelta
    from models import Student, VivaSession
    now = datetime.utcnow()
    cards, latest = {}, []
    for b in batches:
        s = batch_summary(b)
        rnd = 2 if s["r"][2]["n"] else 1
        s["round"] = rnd
        s["areas"] = [{"area": a, "short": SHORT.get(a, a), "v": s["r"][rnd]["areas"][a]} for a in SKILL_AREAS]
        cards[b.id] = s
        for st in b.students:
            done = [x for x in st.sessions if x.status == "done"]
            if done:
                latest.append(max(done, key=lambda x: x.round_no).overall())
    done_q = VivaSession.query.join(Student).filter(VivaSession.status == "done",
                                                    Student.batch_id.in_([b.id for b in batches]))
    recent = [{"s": x, "student": x.student.name, "batch": x.student.batch, "overall": x.overall(),
               "ago": ago(x.created_at, now) if x.created_at else ""}
              for x in done_q.order_by(VivaSession.created_at.desc()).limit(6).all()]
    week = done_q.filter(VivaSession.created_at >= now - timedelta(days=7)).count()
    return {"cards": cards, "recent": recent, "week": week, "avg": mean(latest),
            "students": sum(c["n"] for c in cards.values())}
