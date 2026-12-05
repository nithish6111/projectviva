"""The only module that talks to an LLM. Gemini or OpenAI over plain HTTPS (requests).
There is no offline or pre-written backup: when the AI cannot be reached (no key, timeout, HTTP error,
bad JSON) the public functions raise AIError, and the page shows "Could not reach the AI right now,
please try again" with a Retry button. Scores are never invented."""
import json
import logging
import os
import re
import time

import requests

import prompts
from models import SKILL_AREAS

# Seconds to wait for the AI. There is no offline backup any more, so we wait a little longer than
# the original 8 s brief before showing the Retry page. Override with LLM_TIMEOUT in .env.
TIMEOUT = float(os.getenv("LLM_TIMEOUT") or 20)
# How long to wait for the PRIMARY service when a fallback exists, before handing the prompt to the fallback.
PRIMARY_TIMEOUT = float(os.getenv("LLM_PRIMARY_TIMEOUT") or 12)
log = logging.getLogger("llm")


class AIError(Exception):
    """The AI could not give a usable answer. Pages catch this and show a friendly Retry state."""


def _providers():
    """AI services to try, in order: LLM_PROVIDER first (Gemini by default), then LLM_FALLBACK (NVIDIA by default).
    A service is skipped when its key is missing from .env."""
    order = [os.getenv("LLM_PROVIDER") or "gemini", os.getenv("LLM_FALLBACK") or "nvidia"]
    order = list(dict.fromkeys(p.strip().lower() for p in order if p and p.strip().lower() != "none"))
    return [p for p in order if os.getenv(KEY_VARS.get(p, ""), "").strip()]


# Which .env variable holds the key for each provider.
KEY_VARS = {"gemini": "GEMINI_API_KEY", "openai": "OPENAI_API_KEY", "nvidia": "NVIDIA_API_KEY"}


def has_key():
    """True when at least one AI service (primary or fallback) has a key."""
    return bool(_providers())


def _post(*args, **kwargs):
    """requests.post with ONE retry on HTTP 429 (rate limit). Waits for Retry-After if the server sends it,
    never more than 5 s, then tries once more. Any other error (or a second 429) is raised as usual."""
    r = requests.post(*args, **kwargs)
    # A per-DAY quota (Gemini free tier) will not reset in seconds, so waiting would only delay the Retry page.
    if r.status_code == 429 and "per day" not in r.text.lower():
        try:
            wait = float(r.headers.get("Retry-After") or 3)
        except ValueError:
            wait = 3
        time.sleep(max(1.0, min(wait, 5.0)))
        r = requests.post(*args, **kwargs)
    r.raise_for_status()
    return r


def call_llm(prompt, check=None):
    """Send one prompt and return the model's raw text (or check(text) when a check is given).
    Tries the primary service first; if it fails (down, slow, daily limit, or an answer that fails the check)
    the same prompt goes to the fallback service. Raises the last error only when every service failed."""
    providers = _providers()
    if not providers:
        raise RuntimeError("no API key configured")
    last = None
    for i, name in enumerate(providers):
        # The primary gets a shorter wait when a fallback exists, so a slow Gemini does not double the wait.
        timeout = PRIMARY_TIMEOUT if (i == 0 and len(providers) > 1) else TIMEOUT
        try:
            text = _call_provider(name, prompt, timeout)
            return check(text) if check else text
        except Exception as exc:  # noqa: BLE001 - any failure means "try the next service"
            log.warning("AI service %s failed (%s), %s", name, exc,
                        "trying fallback" if i + 1 < len(providers) else "no more services")
            last = exc
    raise last


def _call_provider(name, prompt, timeout):
    """One request to one service. Returns the model's raw text; raises on any HTTP or format problem."""
    if name == "openai":
        r = _post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {os.getenv('OPENAI_API_KEY')}"},
            json={"model": os.getenv("OPENAI_MODEL") or "gpt-4o-mini", "temperature": 0.4,
                  "messages": [{"role": "user", "content": prompt}]},
            timeout=timeout)
        return r.json()["choices"][0]["message"]["content"]
    if name == "nvidia":
        # NVIDIA's hosted models (build.nvidia.com) speak the same chat format as OpenAI.
        # "Thinking" is switched off: with it on, these models take 15-45 s; without it, about 3 s.
        r = _post(
            "https://integrate.api.nvidia.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {os.getenv('NVIDIA_API_KEY')}"},
            json={"model": os.getenv("NVIDIA_MODEL") or "nvidia/nemotron-3.5-super-vl-120b-a12b",
                  "temperature": 0.4, "max_tokens": 4000,
                  "chat_template_kwargs": {"thinking": False, "enable_thinking": False},
                  "messages": [{"role": "system", "content": "/no_think Reply with JSON only."},
                               {"role": "user", "content": prompt}]},
            timeout=timeout)
        text = r.json()["choices"][0]["message"].get("content") or ""
        if not text.strip():
            raise ValueError("empty answer")
        return text
    # gemini-3.5-flash with low "thinking" answers in a few seconds; older 2.x models are retired.
    model = os.getenv("GEMINI_MODEL") or "gemini-3.5-flash"
    r = _post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        headers={"x-goog-api-key": os.getenv("GEMINI_API_KEY")},
        json={"contents": [{"parts": [{"text": prompt}]}],
              "generationConfig": {"temperature": 0.4, "responseMimeType": "application/json",
                                   "thinkingConfig": {"thinkingLevel": os.getenv("GEMINI_THINKING") or "low"}}},
        timeout=timeout)
    parts = r.json()["candidates"][0]["content"]["parts"]
    # Join the answer text and skip any internal "thought" parts the model may return.
    return "".join(p.get("text", "") for p in parts if not p.get("thought"))


def parse_json(text):
    """Strict-ish JSON parse: strips markdown fences, then json.loads."""
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    try:
        return json.loads(text)
    except ValueError:
        # Some models add a sentence before or after the JSON: keep only the outermost [...] or {...}.
        starts = [i for i in (text.find("["), text.find("{")) if i != -1]
        if not starts:
            raise
        start = min(starts)
        end = text.rfind("]" if text[start] == "[" else "}")
        return json.loads(text[start:end + 1])


def _short(v, limit):
    return " ".join(str(v or "").split())[:limit]


def _short_list(v, lo, hi, limit, name):
    out = [_short(x, limit) for x in v] if isinstance(v, list) else []
    out = [x for x in out if x][:hi]
    if len(out) < lo:
        raise ValueError(f"{name}: need at least {lo} items")
    return out


def validate_understanding(data, tree):
    """Step-1 answer: what the project is. Every file in files_to_read must exist in the repo tree;
    unknown paths are dropped (the AI sometimes invents a plausible path). Raises ValueError if unusable."""
    if not isinstance(data, dict):
        raise ValueError("understanding must be an object")
    in_tree = set(tree)
    files = [p.strip().lstrip("./") for p in data.get("files_to_read") or [] if isinstance(p, str)]
    files = list(dict.fromkeys(p for p in files if p in in_tree))[:8]
    out = {"project_name": _short(data.get("project_name"), 80),
           "one_line_summary": _short(data.get("one_line_summary"), 220),
           "project_type": _short(data.get("project_type"), 40),
           "tech_stack": _short_list(data.get("tech_stack"), 1, 6, 40, "tech_stack"),
           "main_features": _short_list(data.get("main_features"), 2, 6, 90, "main_features"),
           "key_flows": _short_list(data.get("key_flows"), 1, 4, 220, "key_flows"),
           "files_to_read": files}
    if not (out["one_line_summary"] and out["project_type"]):
        raise ValueError("one_line_summary and project_type are required")
    if not files:
        raise ValueError("none of files_to_read exist in the repo")
    return out


def _tanglish(v, english, limit=500):
    """Optional Tanglish copy of an English text. Missing, empty, 'null', or just the English again -> None.
    Never raises: a missing Tanglish only means the page shows English alone."""
    if not isinstance(v, str) or v.strip().lower() in ("", "null", "none"):
        return None
    t = _short(v, limit)
    return t if t and t.lower() != " ".join(str(english or "").split()).lower() else None


def validate_questions(data):
    """Must be 5 items with question/file. 'feature' is the label the student sees. 'question_tanglish' is optional
    (None when missing; never fails the call). 'skill_area' is only a
    hidden tag for the trainer heatmap: an unknown value becomes 'Code Structure' instead of failing."""
    if isinstance(data, dict):
        data = data.get("questions")
    if not isinstance(data, list) or len(data) < 5:
        raise ValueError("expected a list of 5 questions")
    area_by_lower = {a.lower(): a for a in SKILL_AREAS}
    out = []
    for i, item in enumerate(data[:5]):
        area = area_by_lower.get(str(item.get("skill_area", "")).strip().lower(), "Code Structure")
        q, f = str(item.get("question", "")).strip(), str(item.get("file", "")).strip()
        if not (q and f):
            raise ValueError(f"question {i + 1} is missing its text or file")
        out.append({"id": i + 1, "question": q, "file": f, "skill_area": area,
                    "feature": _short(item.get("feature"), 60) or None,
                    "question_tanglish": _tanglish(item.get("question_tanglish"), q)})
    return out


def validate_score(data, q):
    """score 0-5 int, reason str, follow_up only when score <= 3, model_answer and follow_up_tanglish str or None
    (neither ever fails the score)."""
    score = int(data["score"])
    if not 0 <= score <= 5:
        raise ValueError("score out of range")
    follow = data.get("follow_up")
    follow = follow.strip() if isinstance(follow, str) and follow.strip().lower() not in ("", "null", "none") else None
    if score > 3:
        follow = None                     # follow-ups only for weak answers (score 3 or less)
    model = data.get("model_answer")
    model = _short(model, 900) if isinstance(model, str) and model.strip().lower() not in ("", "null", "none") else None
    return {"score": score, "reason": str(data.get("reason", "")).strip() or "Scored by AI.",
            "follow_up": follow, "model_answer": model,
            "follow_up_tanglish": _tanglish(data.get("follow_up_tanglish"), follow) if follow else None}


def _ask(prompt, validate, what):
    """call_llm + parse_json + validate, turning ANY failure into AIError (logged for the developer)."""
    try:
        # The check runs inside call_llm, so an unusable answer from Gemini also falls back to NVIDIA.
        return call_llm(prompt, check=lambda text: validate(parse_json(text)))
    except Exception as exc:
        log.warning("%s failed: %s", what, exc)
        raise AIError(what) from exc


def understand_repo(repo_url, overview):
    """Step 1 (one AI call): tree + README + manifests -> what the project is. Raises AIError."""
    return _ask(prompts.build_understand_prompt(repo_url, overview),
                lambda d: validate_understanding(d, overview["tree"]), "project understanding")


def generate_questions(repo_url, files, project=None):
    """Step 2 (one AI call): -> list of 5 questions about this project. Raises AIError."""
    return _ask(prompts.build_question_prompt(repo_url, files, project), validate_questions, "question generation")


def score_answer(q, answer, project=None):
    """-> {'score', 'reason', 'follow_up', 'model_answer'}. q has question/file/skill_area (+ feature). The project summary keeps
    the follow-up about this project. Raises AIError."""
    return _ask(prompts.build_score_prompt(q, answer, project), lambda d: validate_score(d, q), "scoring")


def validate_plan(data, weak):
    """Training plan must be an object with one complete section per weak area. Raises ValueError if not.
    Returns the plan with sections in the same order as `weak` and extra items trimmed."""
    if not isinstance(data, dict) or not isinstance(data.get("areas"), list):
        raise ValueError("plan must be an object with an 'areas' list")
    by_area = {}
    for item in data["areas"]:
        area = {a.lower(): a for a in SKILL_AREAS}.get(str(item.get("skill_area", "")).strip().lower())
        if area:
            by_area[area] = item

    def texts(v, lo, hi, name):
        out = [str(x).strip() for x in v] if isinstance(v, list) else []
        out = [x for x in out if x]
        if len(out) < lo:
            raise ValueError(f"{name}: need at least {lo} items")
        return out[:hi]

    areas = []
    for w in weak:
        item = by_area.get(w["area"])
        if not item:
            raise ValueError(f"missing section for {w['area']}")
        hands = item.get("hands_on") or {}
        why, goal, lab = (str(item.get("why_weak", "")).strip(), str(item.get("goal", "")).strip(),
                          str(hands.get("title", "")).strip())
        if not (why and goal and lab):
            raise ValueError(f"{w['area']}: why_weak, goal and hands_on.title are required")
        areas.append({"skill_area": w["area"], "why_weak": why, "goal": goal,
                      "topics": texts(item.get("topics"), 3, 4, "topics"),
                      "hands_on": {"title": lab, "steps": texts(hands.get("steps"), 3, 5, "steps"),
                                   "minutes": max(10, min(60, int(hands.get("minutes") or 30)))},
                      "check_questions": texts(item.get("check_questions"), 5, 5, "check_questions"),
                      "resources": texts(item.get("resources"), 2, 3, "resources")})
    return {"title": str(data.get("title", "")).strip() or "Training plan", "areas": areas}


def generate_training_plan(batch_name, weak):
    """weak: [{'area','pct','below50','total'}] (max 3). -> plan. Raises AIError.
    Same rules as questions: 8s timeout and a strict JSON check."""
    return _ask(prompts.build_plan_prompt(batch_name, weak), lambda d: validate_plan(d, weak), "training plan")
