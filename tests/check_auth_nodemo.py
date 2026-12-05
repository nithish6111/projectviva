"""Checks for trainer auth + no fake data. Run from the project folder: .venv/bin/python tests/check_auth_nodemo.py"""
import os, re, sys, json, tempfile
sys.path.insert(0, os.getcwd())
os.environ["SECRET_KEY"] = "test-secret-key-123"
for k in ("GEMINI_API_KEY", "OPENAI_API_KEY"): os.environ.pop(k, None)
import app as appmod, llm, github_reader, auth, trainer_extra
trainer_extra.DATA_DIR = tempfile.mkdtemp()
from models import db, Trainer, Batch, Student, VivaSession, Question, finalize_session
from werkzeug.security import generate_password_hash

tmp = tempfile.mktemp(suffix=".db")
app = appmod.create_app(db_uri="sqlite:///" + tmp)
app.config["TESTING"] = True
results = []
def ok(name, cond, extra=""):
    results.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name + (" " + str(extra) if extra else ""))

def token(c):
    with c.session_transaction() as s:
        s.setdefault("csrf", "tok-" + os.urandom(4).hex()); return s["csrf"]

with app.app_context():
    db.session.add(Trainer(name="Test Trainer", email="t@example.com", password_hash=generate_password_hash("correct-horse")))
    db.session.commit()

c = app.test_client()
# ---------- empty DB, logged out ----------
GET_PAGES = ["/trainer", "/trainer/institute"]
for p in GET_PAGES:
    r = c.get(p); ok(f"logged out GET {p} -> 302 login", r.status_code == 302 and "/trainer/login?next=" in r.headers["Location"], r.status_code)

# make an empty batch to probe batch routes
with app.app_context():
    b = Batch(name="EMPTY-1"); db.session.add(b); db.session.commit(); bid = b.id
batch_pages = [f"/trainer/batch/{bid}", f"/trainer/batch/{bid}?round=2", f"/trainer/batch/{bid}/plan", f"/trainer/batch/{bid}/misconceptions",
               f"/trainer/batch/{bid}/leaderboard", f"/trainer/batch/{bid}/review"]
for p in batch_pages:
    r = c.get(p); ok(f"logged out GET {p} -> 302", r.status_code == 302 and "/trainer/login" in r.headers["Location"], r.status_code)
r = c.get(f"/api/batch/{bid}/live"); ok("logged out API live -> 401 JSON", r.status_code == 401 and r.is_json, r.status_code)
posts = ["/trainer/batches/new", f"/trainer/batch/{bid}/review/item", f"/trainer/batch/{bid}/review/must-ask", f"/trainer/batch/{bid}/review/must-ask/abc/delete"]
for p in posts:
    r = c.post(p, data={"csrf_token": token(c)}); ok(f"logged out POST {p} -> 302", r.status_code == 302 and "/trainer/login" in r.headers["Location"], r.status_code)
# every /trainer + /api rule is covered
rules = [r.rule for r in app.url_map.iter_rules() if r.rule.startswith(("/trainer", "/api"))]
print("trainer/api rules:", rules)

# ---------- login: CSRF, bad pw, open redirect ----------
r = c.post("/trainer/login", data={"email": "t@example.com", "password": "correct-horse"}); ok("login without CSRF -> 400", r.status_code == 400, r.status_code)
r = c.get("/trainer/login"); ok("login page 200", r.status_code == 200 and b"csrf_token" in r.data)
r = c.post("/trainer/login", data={"email": "t@example.com", "password": "nope", "csrf_token": token(c)}, environ_base={"REMOTE_ADDR": "10.0.0.9"})
ok("wrong password -> generic error", r.status_code == 401 and b"Wrong email or password" in r.data)
r = c.post("/trainer/login", data={"email": "nobody@example.com", "password": "x", "csrf_token": token(c)}, environ_base={"REMOTE_ADDR": "10.0.0.9"})
ok("unknown email -> same generic error", r.status_code == 401 and b"Wrong email or password" in r.data)
r = c.post("/trainer/login?next=//evil.com/x", data={"email": "t@example.com", "password": "correct-horse", "csrf_token": token(c), "next": "//evil.com/x"})
ok("open redirect blocked (next=//evil.com)", r.status_code == 302 and r.headers["Location"] in ("/trainer", "http://localhost/trainer"), r.headers.get("Location"))
sc = r.headers.get("Set-Cookie", ""); ok("session cookie HttpOnly + SameSite=Lax", "HttpOnly" in sc and "SameSite=Lax" in sc, sc[:120])
c.post("/trainer/logout", data={"csrf_token": token(c)})
r = c.post("/trainer/login", data={"email": "t@example.com", "password": "correct-horse", "csrf_token": token(c), "next": f"/trainer/batch/{bid}/review"})
ok("login redirects to safe next", r.status_code == 302 and r.headers["Location"].endswith(f"/trainer/batch/{bid}/review"), r.headers.get("Location"))
with c.session_transaction() as s: ok("session regenerated (only trainer_id/csrf keys)", set(s.keys()) <= {"trainer_id", "_permanent", "csrf"}, list(s.keys()))

# ---------- logged in, EMPTY data ----------
for p in GET_PAGES + batch_pages:
    r = c.get(p); ok(f"logged in GET {p} -> 200", r.status_code == 200, r.status_code)
r = c.get(f"/api/batch/{bid}/live"); ok("logged in API live -> 200", r.status_code == 200 and r.is_json)
r = c.get("/trainer"); ok("top bar shows name + Log out", b"Test Trainer" in r.data and b"Log out" in r.data)
# CSRF on trainer POST forms
r = c.post(f"/trainer/batch/{bid}/review/must-ask", data={"text": "Why does your login route hash the password?", "skill_area": "Security"})
ok("must-ask POST without CSRF -> 400", r.status_code == 400, r.status_code)
r = c.post(f"/trainer/batch/{bid}/review/must-ask", data={"text": "Why does your login route hash the password?", "skill_area": "Security", "csrf_token": token(c)})
ok("must-ask POST with CSRF -> 302", r.status_code == 302, r.status_code)
r = c.post("/trainer/logout"); ok("logout without CSRF -> 400", r.status_code == 400, r.status_code)
# new batch form
r = c.post("/trainer/batches/new", data={"name": "INNOVEL-PFS-Dec26", "csrf_token": token(c)}); ok("new batch -> 302 to batch", r.status_code == 302 and "/trainer/batch/" in r.headers["Location"])
r = c.post("/trainer/batches/new", data={"name": "innovel-pfs-dec26", "csrf_token": token(c)}, follow_redirects=True); ok("duplicate batch refused", b"already exists" in r.data)
# zero batches in institute already checked above (EMPTY-1 exists); empty everything: separate fresh app later

# ---------- student pages ----------
anon = app.test_client()
# The banner depends on whether an AI key is set, so test both cases instead of relying on the real .env.
_real_has_key = llm.has_key
llm.has_key = lambda: False
r = anon.get("/student/start"); ok("student start 200 + no-key banner when no AI key", r.status_code == 200 and b"no-ai-banner" in r.data)
llm.has_key = lambda: True
r = anon.get("/student/start"); ok("student start 200 + no banner when an AI key is set", r.status_code == 200 and b"no-ai-banner" not in r.data)
llm.has_key = _real_has_key
ok("student page has no trainer dashboard link", b'href="/trainer"' not in r.data and b"/trainer/batch" not in r.data)
form = {"name": "Asha", "batch": "INNOVEL-PFS-Dec26", "repo_url": "https://github.com/pallets/flask", "round_no": "1", "consent": "on"}
def fake_llm(prompt, check=None):
    text = _fake_text(prompt)
    return check(text) if check else text


orig_fetch, orig_call = (github_reader.read_overview, github_reader.fetch_files, github_reader.fetch_repo_files), llm.call_llm
OV = {"owner": "o", "repo": "r", "tree": ["app.py", "README.md"], "readme": "A demo", "readme_path": "README.md", "manifests": []}
def mock_github(ok_=True):
    """Two-step reader: overview (tree/README/manifests), then the chosen files. ok_=False -> GitHub down."""
    if ok_:
        github_reader.read_overview = lambda url: OV
        github_reader.fetch_files = lambda url, paths, ov=None: [{"path": "app.py", "content": "print(1)"}]
        github_reader.fetch_repo_files = lambda url: [{"path": "app.py", "content": "print(1)"}]
    else:
        github_reader.read_overview = lambda url: (_ for _ in ()).throw(github_reader.GitHubError("Could not reach GitHub: Timeout"))
mock_github()
# Simulate "no AI service configured" without touching the real .env (no live AI calls).
_real_providers = llm._providers
llm._providers = lambda: []
r = c.post("/student/start", data=form)
llm._providers = _real_providers
ok("no AI key: start -> 503 friendly error with Retry", r.status_code == 503 and b"Could not reach the AI right now" in r.data and b"Retry" in r.data)
mock_github(False)
r = c.post("/student/start", data=form); ok("GitHub down: start -> 503 friendly error", r.status_code == 503 and b"Could not read that repo" in r.data)
# AI works
mock_github()
os.environ["GEMINI_API_KEY"] = "fake"
areas = ["Authentication", "Databases", "APIs", "Security", "Code Structure"]
def _fake_text(prompt):
    if "files_to_read" in prompt:   # step 1: project understanding
        return json.dumps({"project_name": "Demo", "one_line_summary": "A tiny demo app", "project_type": "web app",
                           "tech_stack": ["Python"], "main_features": ["prints a number", "starts up"],
                           "key_flows": ["run app.py -> print"], "files_to_read": ["app.py", "missing.py"]})
    if "Return ONLY strict JSON" in prompt and "5 viva questions" in prompt:
        # Tanglish for the first 4 questions; the 5th leaves it out (must fall back to English only).
        return json.dumps({"questions": [dict({"question": f"Why does {a} work this way?", "file": "app.py", "skill_area": a},
                                              **({"question_tanglish": f"TANGLISH-Q{i + 1}: {a} yen ippadi work aagudhu?"} if i < 4 else {}))
                                         for i, a in enumerate(areas)]})
    if "steps" in prompt and "blank" in prompt:
        return json.dumps({"title": "Flow", "steps": [{"file": "app.py", "function": f"f{i}", "what": "does", "why_next": "then"} for i in range(5)], "blank": {"step": 2, "options": ["f2", "x", "y"]}})
    if "hint" in prompt:
        return json.dumps({"questions": [{"question": "Q?", "file": "app.py", "hint": "H"} for _ in range(3)]})
    if FOLLOW["mode"]:   # a weak answer: score 2 + a follow-up (with or without its Tanglish copy)
        d = {"score": 2, "reason": "Partly", "follow_up": "FU-EN: What happens if the input is empty?", "model_answer": "MODEL-ANS: x."}
        if FOLLOW["mode"] == "tanglish":
            d["follow_up_tanglish"] = "TANGLISH-FU: Input empty-a irundha enna aagum?"
        return json.dumps(d)
    return json.dumps({"score": 4, "reason": "Good", "follow_up": None, "follow_up_tanglish": "TANGLISH-IGNORED",
                       "model_answer": "MODEL-ANS: app.py reads the input, checks it, then saves it."})
FOLLOW = {"mode": None}
llm.call_llm = fake_llm
r = c.post("/student/start", data=form); ok("AI ok: start -> 302 to viva", r.status_code == 302 and "/student/viva/" in r.headers["Location"], r.status_code)
sid = r.headers["Location"].rstrip("/").split("/")[-1]
r = c.get(f"/student/viva/{sid}"); ok("viva page 200", r.status_code == 200)
ok("tanglish: question page shows English and Tanglish side by side", b'class="sv-bi"' in r.data and b"Why does Authentication work this way?" in r.data
   and b"TANGLISH-Q1: Authentication yen ippadi" in r.data and b'>English</p>' in r.data and b'>Tanglish</p>' in r.data)
with app.app_context():
    qs = db.session.get(VivaSession, sid).questions
    ok("tanglish: saved on the Question row from the same questions call", [q.text_tanglish and q.text_tanglish.split(":")[0] for q in qs[:4]] == [f"TANGLISH-Q{i}" for i in range(1, 5)])
    ok("tanglish: missing for Q5 -> None (English only)", qs[4].text_tanglish is None)
llm.call_llm = lambda p, check=None: (_ for _ in ()).throw(TimeoutError("slow"))
r = c.post(f"/student/viva/{sid}/answer", data={"answer": "Because hashing protects passwords"})
ok("AI timeout on scoring -> 503, answer kept for Retry", r.status_code == 503 and b"Because hashing protects passwords" in r.data)
with app.app_context(): ok("no score invented", db.session.get(VivaSession, sid).questions[0].score is None)
llm.call_llm = fake_llm
for i in range(6):
    r = c.post(f"/student/viva/{sid}/answer", data={"answer": "Because it validates input"})
ok("viva finishes -> report", "/student/report/" in r.headers.get("Location", ""), r.headers.get("Location"))
with app.app_context():
    s = db.session.get(VivaSession, sid); stid = s.student_id; code = appmod.hmac.new(app.config["SECRET_KEY"].encode(), sid.encode(), appmod.hashlib.sha256).hexdigest()[:12]
with app.app_context():
    qs = db.session.get(VivaSession, sid).questions
    ok("model answer saved on every scored question", all(q.model_answer and q.model_answer.startswith("MODEL-ANS") for q in qs if q.score is not None) and any(q.score is not None for q in qs))
r = anon.get(f"/student/report/{sid}")
ok("report shows model answer in a collapsed <details>", b"See the right answer" in r.data and b"MODEL-ANS" in r.data and b'<details class="sv-model">' in r.data and b"<details class=\"sv-model\" open" not in r.data)
with app.app_context():
    q0 = db.session.get(VivaSession, sid).questions[0]; q0.model_answer = None; db.session.commit()
r = anon.get(f"/student/report/{sid}")
ok("old answer with no model answer: control hidden", r.data.count(b'<details class="sv-model">') == len(qs) - 1)
ok("validate_score: missing model_answer -> None, score kept", llm.validate_score({"score": 2, "reason": "r", "follow_up": "x?"}, {})["model_answer"] is None)
r = anon.get(f"/student/report/{sid}")
ok("tanglish: report shows Tanglish next to English for Q1-Q4", all(f"TANGLISH-Q{i}".encode() in r.data for i in range(1, 5)) and r.data.count(b'class="sv-bi"') == 4)
ok("tanglish: report Q5 (no Tanglish) shows English only", b"Why does Code Structure work this way?" in r.data and b"TANGLISH-Q5" not in r.data)
with app.app_context(): ok("tanglish: no follow-up -> follow_up_tanglish ignored", all(q.follow_up_tanglish is None for q in db.session.get(VivaSession, sid).questions))
# follow-up with Tanglish (Q1), then a follow-up whose Tanglish is missing (Q2)
FOLLOW["mode"] = "tanglish"
r = c.post("/student/start", data=dict(form, name="Ravi")); sid2 = r.headers["Location"].rstrip("/").split("/")[-1]
r = c.post(f"/student/viva/{sid2}/answer", data={"answer": "not sure"}); r = c.get(f"/student/viva/{sid2}")
ok("tanglish: follow-up shown in English and Tanglish", b"FU-EN: What happens if the input is empty?" in r.data and b"TANGLISH-FU: Input empty-a" in r.data and r.data.count(b'class="sv-bi"') == 2)
with app.app_context(): ok("tanglish: follow-up Tanglish saved from the scoring call", db.session.get(VivaSession, sid2).questions[0].follow_up_tanglish.startswith("TANGLISH-FU"))
c.post(f"/student/viva/{sid2}/answer", data={"answer": "it fails"})
FOLLOW["mode"] = "english"
c.post(f"/student/viva/{sid2}/answer", data={"answer": "not sure"}); r = c.get(f"/student/viva/{sid2}")
ok("tanglish: follow-up without Tanglish -> English only, call not failed", r.status_code == 200 and b"FU-EN:" in r.data and b"TANGLISH-FU" not in r.data and r.data.count(b'class="sv-bi"') == 1)
FOLLOW["mode"] = None
for i in range(6): c.post(f"/student/viva/{sid2}/answer", data={"answer": "Because it validates input"})
r = anon.get(f"/student/report/{sid2}")
ok("tanglish: report shows the follow-up Tanglish", r.status_code == 200 and b"TANGLISH-FU: Input empty-a" in r.data and b"FU-EN:" in r.data)
vq = llm.validate_questions({"questions": [{"question": f"Q{i}?", "file": "a.py", "question_tanglish": t_} for i, t_ in enumerate(["null", "", "Q2?", None, "  Q4 Tanglish  "])]})
ok("validate_questions: null/empty/same-as-English/missing Tanglish -> None, no failure", [q["question_tanglish"] for q in vq] == [None, None, None, None, "Q4 Tanglish"])
ok("validate_score: follow_up_tanglish dropped when there is no follow-up", llm.validate_score({"score": 5, "reason": "r", "follow_up": None, "follow_up_tanglish": "x"}, {})["follow_up_tanglish"] is None)
# ---------- whole-viva timer (VIVA_SECONDS for all questions together, held on the server) ----------
from datetime import datetime as _dt, timedelta as _td
def _shift(s_id, secs):
    """Move the session's start back by secs (as if that much time had passed)."""
    with app.app_context():
        s = db.session.get(VivaSession, s_id); s.started_at = s.started_at - _td(seconds=secs); db.session.commit()
def _left(data):
    m = re.search(rb'data-left="(-?\d+)"', data); return int(m.group(1)) if m else None
r = c.post("/student/start", data=dict(form, name="Timer One")); tsid = r.headers["Location"].rstrip("/").split("/")[-1]
with app.app_context(): ok("timer: new session stores the limit, clock not started before Q1 is seen", db.session.get(VivaSession, tsid).time_limit == appmod.VIVA_SECONDS and db.session.get(VivaSession, tsid).started_at is None)
r = c.get(f"/student/viva/{tsid}")
ok("timer: pill shows on the question screen with ~10:00 left", b'id="sv-timer"' in r.data and b" left</span>" in r.data and appmod.VIVA_SECONDS - 2 <= _left(r.data) <= appmod.VIVA_SECONDS and (b"10:00" in r.data or b"09:5" in r.data))
ok("timer: not red with plenty of time", b'class="sv-timer "' in r.data)
with app.app_context(): t0 = db.session.get(VivaSession, tsid).started_at
_shift(tsid, 300); r = c.get(f"/student/viva/{tsid}")
with app.app_context(): t1 = db.session.get(VivaSession, tsid).started_at
ok("timer: refresh keeps the remaining time (start not reset)", 297 <= _left(r.data) <= 300 and t1 == t0 - _td(seconds=300), _left(r.data))
c.post(f"/student/viva/{tsid}/answer", data={"answer": "Because it validates input"}); r = c.get(f"/student/viva/{tsid}")
ok("timer: counts down on the next question too", b'id="sv-timer"' in r.data and _left(r.data) <= 300)
_shift(tsid, 250); r = c.get(f"/student/viva/{tsid}")
ok("timer: under 1 minute -> red (is-low)", b'class="sv-timer is-low"' in r.data and 0 < _left(r.data) < 60, _left(r.data))
_calls = {"n": 0}
def _count_llm(p, check=None):
    _calls["n"] += 1; return fake_llm(p, check)
llm.call_llm = _count_llm
_shift(tsid, 120); r = c.get(f"/student/viva/{tsid}")
ok("timer: expired -> GET goes to the report", r.status_code == 302 and f"/student/report/{tsid}" in r.headers["Location"])
with app.app_context():
    s = db.session.get(VivaSession, tsid); qs_t = s.questions
    ok("timer: expired session finished with the rest scored 0, no AI call", s.status == "done" and qs_t[0].score == 4 and all(q.score == 0 and not q.answer for q in qs_t[1:]) and _calls["n"] == 0)
    ok("timer: skill scores computed (blanks count as 0)", any(x.pct == 0 for x in s.scores))
r = c.post(f"/student/viva/{tsid}/answer", data={"answer": "late"}); ok("timer: answer after finish -> report, ignored", "/student/report/" in r.headers["Location"])
r = anon.get(f"/student/report/{tsid}"); ok("timer: report renders, blanks shown as Not answered", r.status_code == 200 and b"Not answered" in r.data and b"See the right answer" in r.data)
# grace: an answer that arrives just after 0 is still marked; one well past the grace is not
r = c.post("/student/start", data=dict(form, name="Timer Two")); tsid2 = r.headers["Location"].rstrip("/").split("/")[-1]
c.get(f"/student/viva/{tsid2}"); _shift(tsid2, appmod.VIVA_SECONDS + 5); _calls["n"] = 0
r = c.post(f"/student/viva/{tsid2}/answer", data={"answer": "Because it validates input"})
with app.app_context():
    qs_t = db.session.get(VivaSession, tsid2).questions
    ok("timer: answer within the grace is marked, then the viva finishes", "/student/report/" in r.headers["Location"] and qs_t[0].score == 4 and _calls["n"] == 1 and all(q.score == 0 for q in qs_t[1:]))
r = c.post("/student/start", data=dict(form, name="Timer Three")); tsid3 = r.headers["Location"].rstrip("/").split("/")[-1]
c.get(f"/student/viva/{tsid3}"); _shift(tsid3, appmod.VIVA_SECONDS + appmod.VIVA_GRACE + 10); _calls["n"] = 0
r = c.post(f"/student/viva/{tsid3}/answer", data={"answer": "Because it validates input"})
with app.app_context(): ok("timer: answer after the grace -> not marked (0), no AI call", all(q.score == 0 for q in db.session.get(VivaSession, tsid3).questions) and _calls["n"] == 0)
r = c.post("/student/start", data=dict(form, name="Timer Four")); tsid4 = r.headers["Location"].rstrip("/").split("/")[-1]
c.get(f"/student/viva/{tsid4}"); _shift(tsid4, appmod.VIVA_SECONDS + 1); _calls["n"] = 0
r = c.post(f"/student/viva/{tsid4}/answer", data={"answer": ""})
with app.app_context(): ok("timer: blank auto-submit at 0 -> score 0, no AI call", all(q.score == 0 for q in db.session.get(VivaSession, tsid4).questions) and _calls["n"] == 0)
llm.call_llm = fake_llm
with app.app_context():
    s = db.session.get(VivaSession, sid2); s.status, s.current_index, s.time_limit, s.started_at = "in_progress", 0, None, None; db.session.commit()
r = c.get(f"/student/viva/{sid2}")
with app.app_context(): ok("timer: older session without a limit -> not timed, no pill", r.status_code == 200 and b'id="sv-timer"' not in r.data and db.session.get(VivaSession, sid2).started_at is None)
with app.app_context():
    s = db.session.get(VivaSession, sid2); s.status, s.current_index = "done", len(s.questions); db.session.commit()
for p in [f"/student/report/{sid}", f"/student/card/{sid}", f"/student/progress/{stid}", f"/verify/{code}", f"/student/trace/{sid}", f"/student/practice/{sid}"]:
    r = anon.get(p); ok(f"student (logged out) GET {p.split('/')[1]}/{p.split('/')[2]} -> 200", r.status_code == 200, r.status_code)
    ok(f"  no trainer links on {p.split('/')[2]}", b"/trainer/batch" not in r.data and b'href="/trainer"' not in r.data)
r = c.post(f"/student/practice/{sid}/answer", json={"question": "Q?", "file": "app.py", "skill_area": "APIs", "hint": "H", "answer": "a"}); ok("practice score 200", r.status_code == 200)
llm.call_llm = lambda p, check=None: (_ for _ in ()).throw(TimeoutError("slow"))
r = c.get(f"/student/trace/{sid}"); ok("trace AI down -> 503 Retry page", r.status_code == 503 and b"Retry" in r.data)
r = c.get(f"/student/practice/{sid}"); ok("practice AI down -> 503 Retry page", r.status_code == 503 and b"Retry" in r.data)
r = c.post(f"/student/practice/{sid}/answer", json={"question": "Q?", "file": "app.py", "skill_area": "APIs", "hint": "H", "answer": "a"}); ok("practice score AI down -> 503 JSON, no score", r.status_code == 503 and "score" not in r.get_json())
# trainer pages with only Round 1 data, AI down
with app.app_context(): nb = Batch.query.filter_by(name="INNOVEL-PFS-Dec26").first().id
for p in [f"/trainer/batch/{nb}", f"/trainer/batch/{nb}?round=2", f"/trainer/batch/{nb}/misconceptions", f"/trainer/batch/{nb}/misconceptions?round=2", f"/trainer/batch/{nb}/leaderboard", f"/trainer/batch/{nb}/review", "/trainer/institute", "/trainer/institute?round=2", "/trainer"]:
    r = c.get(p); ok(f"round-1-only GET {p} -> 200", r.status_code == 200, r.status_code)
r = c.get(f"/trainer/batch/{nb}/plan"); ok("plan AI down -> 503 Retry (not invented)", r.status_code == 503 and b"Retry" in r.data, r.status_code)
r = c.get(f"/trainer/batch/{nb}/plan?round=2"); ok("plan no round-2 scores -> 200 empty state", r.status_code == 200 and b"No scores to plan from yet" in r.data, r.status_code)
r = c.get(f"/trainer/batch/{nb}/review"); ok("review shows real asked question", b"Why does Authentication work this way?" in r.data)
r = c.get("/"); ok("landing 200, no student names", r.status_code == 200 and b"Asha" not in r.data)
llm.call_llm = orig_call; github_reader.read_overview, github_reader.fetch_files, github_reader.fetch_repo_files = orig_fetch

# ---------- lockout ----------
c2 = app.test_client(); ip = {"REMOTE_ADDR": "10.9.9.9"}
c2.get("/trainer/login", environ_base=ip)
codes = [c2.post("/trainer/login", data={"email": "t@example.com", "password": "bad", "csrf_token": token(c2)}, environ_base=ip).status_code for _ in range(5)]
r = c2.post("/trainer/login", data={"email": "t@example.com", "password": "correct-horse", "csrf_token": token(c2)}, environ_base=ip)
ok("lockout after 5 bad logins (6th, correct pw) -> 429", codes == [401] * 5 and r.status_code == 429 and b"Too many failed logins" in r.data, (codes, r.status_code))
r = c2.post("/trainer/login", data={"email": "t@example.com", "password": "correct-horse", "csrf_token": token(c2)}, environ_base={"REMOTE_ADDR": "10.1.1.1"})
ok("other IP not locked", r.status_code == 302)

# ---------- fully empty DB ----------
tmp2 = tempfile.mktemp(suffix=".db"); app2 = appmod.create_app(db_uri="sqlite:///" + tmp2)
with app2.app_context():
    db.session.add(Trainer(name="T2", email="t2@example.com", password_hash=generate_password_hash("correct-horse"))); db.session.commit()
c3 = app2.test_client(); c3.get("/trainer/login")
c3.post("/trainer/login", data={"email": "t2@example.com", "password": "correct-horse", "csrf_token": token(c3)}, environ_base={"REMOTE_ADDR": "10.2.2.2"})
for p in ["/", "/student/start", "/trainer", "/trainer/institute", "/trainer/institute?round=2", "/trainer/login"]:
    r = c3.get(p); ok(f"empty DB GET {p} -> 200 (or 302 login)", r.status_code in (200, 302), r.status_code)
print("\n%d/%d passed" % (sum(x for _, x in results), len(results)))
os.remove(tmp); os.remove(tmp2)
