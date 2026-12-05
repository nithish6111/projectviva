"""Student extras (Flask Blueprint): "Trace the flow" and "Practice mode".

Both read the session's public repo once per page load (github_reader) and NEVER store code or results.
Nothing is written to the database. Any LLM call: 8s timeout (llm.call_llm) and strict JSON validation.
If GitHub or the AI fails, the page says "Could not reach the AI right now, please try again" with a Retry
button; nothing is invented. Registered in app.py with one import and one register_blueprint line."""
import logging

from flask import Blueprint, abort, jsonify, render_template, request, url_for

import llm
import project_reader
import prompts_student
from models import SKILL_AREAS, VivaSession, db

bp = Blueprint("student_extra", __name__)
log = logging.getLogger("student_extra")


def _session(session_id):
    sess = db.session.get(VivaSession, session_id)
    if not sess:
        abort(404)
    return sess


AI_DOWN = "Could not reach the AI right now, please try again"


def _ask(sess, make_prompt, validate, what):
    """Read the files step 1 chose for this session (not stored), build the prompt, ask the AI once and validate
    the JSON. Any GitHub or AI failure -> llm.AIError."""
    try:
        files = project_reader.files_for(sess)
        return validate(llm.parse_json(llm.call_llm(make_prompt(files))))
    except Exception as exc:
        log.warning("%s failed: %s", what, exc)
        raise llm.AIError(what) from exc


def _retry_page(sess, retry_url):
    return render_template("ai_error.html", title=AI_DOWN, retry_url=retry_url,
                           message="We could not read your repo or reach the AI. Nothing was lost.",
                           back_url=url_for("student_report", session_id=sess.id), back_label="Back to my report"), 503


def _text(v, limit=240):
    return str(v or "").strip()[:limit]


# ---------------------------------------------------------------- Trace the flow
def validate_flow(data):
    """5-6 ordered steps (file, function, what, why_next) plus one blank with 3 options. Raises ValueError if not."""
    if not isinstance(data, dict) or not isinstance(data.get("steps"), list):
        raise ValueError("flow must be an object with a 'steps' list")
    steps = []
    for i, s in enumerate(data["steps"][:6]):
        step = {k: _text(s.get(k)) for k in ("file", "function", "what", "why_next")}
        if not all(step.values()):
            raise ValueError(f"step {i + 1} is missing a field")
        steps.append(step)
    if len(steps) < 5:
        raise ValueError("need 5 or 6 steps")
    blank = data.get("blank") or {}
    idx = int(blank.get("step", -1))
    options = [_text(o, 120) for o in blank.get("options") or []]
    if not 1 <= idx < len(steps):
        raise ValueError("blank.step must be a step after the first")
    if len(options) != 3 or len({o.lower() for o in options}) != 3 or steps[idx]["function"].lower() not in (o.lower() for o in options):
        raise ValueError("blank.options must be 3 different options including the real function")
    return {"title": _text(data.get("title"), 120) or "How one request travels through your code",
            "steps": steps, "blank": {"step": idx, "options": options}}


def build_flow(sess):
    """-> flow built from this repo, following one of the project's own key flows. Raises llm.AIError."""
    return _ask(sess, lambda files: prompts_student.build_trace_prompt(sess.repo_url, files, sess.project()),
                validate_flow, "trace generation")


@bp.route("/student/trace/<session_id>")
def trace(session_id):
    sess = _session(session_id)
    try:
        flow = build_flow(sess)
    except llm.AIError:
        return _retry_page(sess, url_for("student_extra.trace", session_id=sess.id))
    return render_template("trace.html", sess=sess, flow=flow)


# ---------------------------------------------------------------- Practice mode
def validate_practice(data, area, n=3):
    """n questions with question, file and hint. Raises ValueError if not."""
    if isinstance(data, dict):
        data = data.get("questions")
    if not isinstance(data, list) or len(data) < n:
        raise ValueError(f"expected {n} questions")
    out = []
    for i, item in enumerate(data[:n]):
        q = {"question": _text(item.get("question"), 400), "file": _text(item.get("file"), 200),
             "skill_area": area, "hint": _text(item.get("hint"), 500)}
        if not all(q.values()):
            raise ValueError(f"question {i + 1} is missing a field")
        out.append(q)
    return out


def weakest_area(sess):
    """Lowest scored area of this session; the first question's area if nothing is scored; else the first area."""
    assessed = {a: v for a, v in sess.skill_pcts().items() if v is not None}
    if assessed:
        return min(SKILL_AREAS, key=lambda a: (assessed.get(a, 101), SKILL_AREAS.index(a)))
    return sess.questions[0].skill_area if sess.questions else SKILL_AREAS[0]


def weak_features(sess, area):
    """Features of this session's questions in `area`, lowest score first (only those scored 3 or less)."""
    qs = sorted((q for q in sess.questions if q.skill_area == area and q.feature and q.score is not None
                 and q.score <= 3), key=lambda q: q.score)
    return list(dict.fromkeys(q.feature for q in qs))[:3]


def build_practice(sess, area):
    """-> 3 practice questions for this area, about the project's own main features (and the features the
    student scored lowest on in that area). Raises llm.AIError."""
    return _ask(sess, lambda files: prompts_student.build_practice_prompt(sess.repo_url, area, files, sess.project(),
                                                                          weak_features(sess, area)),
                lambda d: validate_practice(d, area), "practice generation")


@bp.route("/student/practice/<session_id>")
def practice(session_id):
    sess = _session(session_id)
    area = request.args.get("area", "")
    area = next((a for a in SKILL_AREAS if a.lower() == area.strip().lower()), None) or weakest_area(sess)
    try:
        questions = build_practice(sess, area)
    except llm.AIError:
        return _retry_page(sess, url_for("student_extra.practice", session_id=sess.id, area=area))
    pcts = sess.skill_pcts()
    return render_template("practice.html", sess=sess, area=area, questions=questions, pcts=pcts,
                           score_url=f"/student/practice/{sess.id}/answer")


@bp.route("/student/practice/<session_id>/answer", methods=["POST"])
def practice_answer(session_id):
    """Score one practice answer. Stateless: the page sends the question back with the answer. Nothing is saved."""
    _session(session_id)
    body = request.get_json(silent=True) or {}
    area = next((a for a in SKILL_AREAS if a == body.get("skill_area")), None)
    q = {"question": _text(body.get("question"), 400), "file": _text(body.get("file"), 200),
         "skill_area": area, "hint": _text(body.get("hint"), 500)}
    answer = _text(body.get("answer"), 2000)
    if not (area and q["question"] and q["hint"]):
        return jsonify(error="Bad request"), 400
    try:
        data = llm.parse_json(llm.call_llm(prompts_student.build_practice_score_prompt(q, answer)))
        score = int(data["score"])
        if not 0 <= score <= 5:
            raise ValueError("score out of range")
        result = {"score": score, "reason": _text(data.get("reason"), 300) or "Scored by AI."}
    except Exception as exc:                     # no score is invented: the page shows the error and lets them retry
        log.warning("practice scoring failed: %s", exc)
        return jsonify(error=AI_DOWN), 503
    resp = jsonify(**result, hint=q["hint"])
    resp.headers["Cache-Control"] = "no-store"
    return resp
