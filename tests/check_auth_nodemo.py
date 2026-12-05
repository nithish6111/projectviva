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
        return json.dumps({"questions": [{"question": f"Why does {a} work this way?", "file": "app.py", "skill_area": a} for a in areas]})
    if "steps" in prompt and "blank" in prompt:
        return json.dumps({"title": "Flow", "steps": [{"file": "app.py", "function": f"f{i}", "what": "does", "why_next": "then"} for i in range(5)], "blank": {"step": 2, "options": ["f2", "x", "y"]}})
    if "hint" in prompt:
        return json.dumps({"questions": [{"question": "Q?", "file": "app.py", "hint": "H"} for _ in range(3)]})
    return json.dumps({"score": 4, "reason": "Good", "follow_up": None})
llm.call_llm = fake_llm
r = c.post("/student/start", data=form); ok("AI ok: start -> 302 to viva", r.status_code == 302 and "/student/viva/" in r.headers["Location"], r.status_code)
sid = r.headers["Location"].rstrip("/").split("/")[-1]
ok("viva page 200", c.get(f"/student/viva/{sid}").status_code == 200)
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
