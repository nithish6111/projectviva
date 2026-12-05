"""LLM prompts for the student-side extras: Trace the flow and Practice mode.
Stance: we check that the student UNDERSTANDS their own code flow. Most code is written with AI help and that is fine."""
import json

from models import SKILL_AREAS
from prompts import project_text

AREAS_TEXT = ", ".join(SKILL_AREAS)


def files_blob(files):
    """files: [{'path','content'}]. Code goes to the LLM only for this one call; it is never stored."""
    return "\n\n".join(f"=== {f['path']} ===\n{f['content']}" for f in files)


TRACE_PROMPT = """You are a friendly code mentor. Below are files from a student's public GitHub project.
{project}
{flow_rule}
Describe how that flow travels through THIS code, as 5 or 6 ordered steps from where it starts (a click, a key press,
a command, a request, a training run) to where it ends.
Rules:
- Every step names a real file from the list below and a real function, class method or line of code in it.
- "what" is one short sentence saying what happens in that step. Do NOT put the function name inside "what".
- "why_next" is one short sentence saying why the NEXT step has to come after this one (for the last step: why the flow ends here).
- Choose ONE step (not the first) to hide: "blank.step" is its 0-based index and "blank.options" are exactly 3 function
  names or code snippets, one of them the real one (same spelling as that step's "function"), the other two plausible but wrong.
- Plain English, short.

Return ONLY strict JSON, no markdown:
{{"title": "What happens when ...", "steps": [{{"file": "routes.py", "function": "login()", "what": "...", "why_next": "..."}}], "blank": {{"step": 2, "options": ["a()", "b()", "c()"]}}}}

Repository: {repo}

FILES:
{files}
"""

PRACTICE_PROMPT = """You are a friendly but sharp technical interviewer helping a college student practise.
Below are files from THEIR public GitHub project.
{project}
The student is weak in the skill area "{area}".{weak_features}

Write exactly 3 practice questions about THIS project's own main features (listed above), choosing the parts that
need "{area}" thinking. Never ask a generic textbook question, and never ask about login, APIs, databases,
deployment or git unless that is really one of this project's main features. Rules:
- Each question names the exact file (and function if possible) and the feature it is about.
- Ask "why did you..." or "what happens if..." questions. No definitions or trivia.
- Under 40 words each, simple English.
- "hint" is a short model answer (1-2 sentences) the student sees after answering.

Return ONLY strict JSON, no markdown:
[{{"question": "...", "file": "path/in/repo.py", "hint": "..."}}]

Repository: {repo}

FILES:
{files}
"""

PRACTICE_SCORE_PROMPT = """You are a friendly technical interviewer. This is PRACTICE, so be encouraging and specific.
Skill area: {area}
File: {file}
Question: {question}
Model answer (for you only): {hint}
Student's answer: {answer}

Score the answer from 0 to 5 (0 = blank or wrong, 3 = partly right, 5 = clear and shows they understand WHY).
Give a one-line reason that says what was right or what was missing.

Return ONLY strict JSON, no markdown:
{{"score": 3, "reason": "one line"}}
"""


def _project_block(project):
    text = project_text(project)
    return f"What the project is (read earlier):\n{text}\n" if text else ""


def build_trace_prompt(repo, files, project=None):
    """Uses the project's own key flows from step 1 when there are some; otherwise the model picks the main flow."""
    flows = (project or {}).get("key_flows") or []
    if flows:
        rule = ("Trace ONE of these key flows of this project (pick the one the files below show best):\n"
                + "\n".join(f"- {f}" for f in flows))
    else:
        rule = "Pick the ONE main flow this project is built around (what a user or the program mainly does)."
    return TRACE_PROMPT.format(repo=repo, files=files_blob(files), project=_project_block(project), flow_rule=rule)


def build_practice_prompt(repo, area, files, project=None, weak_features=None):
    """weak_features: features of this session's questions that scored lowest in `area` (may be empty)."""
    extra = f" In the viva they struggled most with: {', '.join(weak_features)}." if weak_features else ""
    return PRACTICE_PROMPT.format(repo=repo, area=area, files=files_blob(files), project=_project_block(project),
                                  weak_features=extra)


def build_practice_score_prompt(q, answer):
    return PRACTICE_SCORE_PROMPT.format(area=q["skill_area"], file=q["file"], question=q["question"],
                                        hint=q["hint"], answer=json.dumps(answer)[1:-1])
