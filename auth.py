"""Trainer sign-in (Flask Blueprint): /trainer/login, POST /trainer/logout, the login_required decorator,
a per-session CSRF token for trainer forms, and a simple brute-force guard.

How it works, in plain words:
- A trainer row (models.Trainer) holds a password HASH (werkzeug), never the password itself.
- After a good login we clear the old session (no session fixation) and store only the trainer's id.
- Every trainer page and trainer API is wrapped in @login_required. Pages send a logged-out visitor to the
  login page (with ?next= so they come back); JSON APIs answer 401 instead of a redirect.
- Every trainer POST form carries a hidden csrf_token that must match the one in the session.
- 5 wrong passwords from one IP inside 10 minutes lock that IP out for 10 minutes (kept in memory).
Trainers are created from the command line only: python create_trainer.py (no sign-up page)."""
import hmac
import secrets
import threading
import time
from functools import wraps
from urllib.parse import urlsplit

from flask import (Blueprint, abort, current_app, g, jsonify, redirect, render_template, request, session,
                   url_for)
from werkzeug.security import check_password_hash, generate_password_hash

from models import Trainer, db

bp = Blueprint("auth", __name__)

MAX_FAILS, WINDOW, LOCK = 5, 10 * 60, 10 * 60   # 5 bad logins in 10 min -> locked for 10 min
_fails = {}                                     # ip -> list of failure timestamps
_locked = {}                                    # ip -> time the lock ends
_lock = threading.Lock()
# A real hash to check against when the email is unknown, so a wrong email and a wrong password take the
# same time (an attacker cannot learn which emails exist from response speed).
_DUMMY_HASH = generate_password_hash(secrets.token_hex(16))


# ---------- brute-force guard ----------
def _client_ip():
    return request.remote_addr or "unknown"


def locked_for(ip, now=None):
    """Seconds this IP must still wait, or 0."""
    now = now or time.time()
    with _lock:
        until = _locked.get(ip, 0)
        if until <= now:
            _locked.pop(ip, None)
            return 0
        return int(until - now) + 1


def record_fail(ip, now=None):
    now = now or time.time()
    with _lock:
        recent = [t for t in _fails.get(ip, []) if now - t < WINDOW] + [now]
        _fails[ip] = recent
        if len(recent) >= MAX_FAILS:
            _locked[ip] = now + LOCK
            _fails.pop(ip, None)


def clear_fails(ip):
    with _lock:
        _fails.pop(ip, None)


# ---------- CSRF ----------
def csrf_token():
    """The session's CSRF token (made on first use). Templates call {{ csrf_token() }}."""
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]


def check_csrf():
    """Abort 400 unless the POSTed csrf_token matches the session's token (constant-time compare)."""
    sent, want = request.form.get("csrf_token", ""), session.get("csrf", "")
    if not (want and sent and hmac.compare_digest(sent, want)):
        abort(400, description="Your form expired. Go back, reload the page and try again.")


# ---------- who is logged in ----------
def current_trainer():
    """The logged-in Trainer or None (looked up once per request, kept on flask.g)."""
    if "trainer" not in g:
        tid = session.get("trainer_id")
        g.trainer = db.session.get(Trainer, tid) if tid else None
    return g.trainer


def safe_next(target):
    """Only allow a relative path on this site (blocks //evil.com and https://evil.com redirects)."""
    if not target or not target.startswith("/") or target.startswith("//") or "\\" in target:
        return None
    parts = urlsplit(target)
    return target if not parts.scheme and not parts.netloc else None


def login_required(view):
    """Wrap every trainer route. Logged out: pages -> 302 to the login page, APIs -> 401 JSON.
    Logged in: POSTs must also carry a valid CSRF token."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not current_trainer():
            if request.path.startswith("/api/") or request.is_json:
                return jsonify(error="Trainer login required"), 401
            nxt = request.full_path.rstrip("?") if request.method == "GET" else request.path
            return redirect(url_for("auth.login", next=nxt))
        if request.method == "POST":
            check_csrf()
        return view(*args, **kwargs)
    wrapped.login_required = True               # app.py checks every trainer route carries this mark
    return wrapped


# ---------- routes ----------
@bp.route("/trainer/login", methods=["GET", "POST"])
def login():
    nxt = safe_next(request.values.get("next")) or url_for("trainer")
    if current_trainer() and request.method == "GET":
        return redirect(nxt)
    error, email, status = None, "", 200
    if request.method == "POST":
        check_csrf()
        ip = _client_ip()
        email = request.form.get("email", "").strip().lower()[:200]
        wait = locked_for(ip)
        if wait:
            error, status = f"Too many failed logins. Try again in {max(1, wait // 60)} minute(s).", 429
        else:
            trainer = Trainer.query.filter_by(email=email).first() if email else None
            ok = check_password_hash(trainer.password_hash if trainer else _DUMMY_HASH,
                                     request.form.get("password", ""))
            if trainer and ok:
                clear_fails(ip)
                session.clear()                 # new session on login (stops session fixation)
                session["trainer_id"] = trainer.id
                session.permanent = True
                return redirect(nxt)
            record_fail(ip)
            error, status = "Wrong email or password", 401
            current_app.logger.info("failed trainer login from %s", ip)
    return render_template("login.html", error=error, email=email, next=request.values.get("next", "")), status


@bp.route("/trainer/logout", methods=["POST"])
def logout():
    check_csrf()
    session.clear()
    return redirect(url_for("auth.login"))


@bp.app_context_processor
def inject_auth():
    return {"current_trainer": current_trainer(), "csrf_token": csrf_token}


@bp.app_errorhandler(400)
def bad_request(exc):
    """A friendly page for a rejected form (most often an expired CSRF token after a server restart)."""
    return render_template("ai_error.html", title="That form could not be accepted",
                           message=getattr(exc, "description", "") or "Reload the page and try again.",
                           retry_url=request.referrer if safe_next(urlsplit(request.referrer or "").path) else url_for("index"),
                           back_url=url_for("index"), back_label="Home"), 400
