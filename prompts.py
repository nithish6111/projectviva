"""The exact LLM prompts. Edit wording here; no prompt text lives anywhere else."""
import json

from models import SKILL_AREAS

AREAS_TEXT = ", ".join(SKILL_AREAS)

# ---------- Step 1: understand the repo (one call) ----------
# Input: the file tree (paths only), the README and the manifest files. No code files yet.
# Output: what the project IS, so step 2 asks about THIS project instead of guessed topics.
UNDERSTAND_PROMPT = """You are a senior developer reading a college student's public GitHub project for the first time.
Below are its file tree (paths only), its README and its manifest files (dependencies).
Work out what this project actually is and does. Do not assume it is a web app: it may be a game, an ML model,
a CLI tool, a mobile app, a library, a data analysis, a bot, anything. Judge from the files, not from habit.

Return ONLY strict JSON, no markdown, in this shape:
{{"project_name": "...",
  "one_line_summary": "what the project does, in plain words, under 25 words",
  "project_type": "web app | ML model | game | CLI tool | mobile app | library | data analysis | bot | other (short)",
  "tech_stack": ["language", "main framework or library", "..."],
  "main_features": ["3 to 6 short phrases, each a thing THIS project does"],
  "key_flows": ["2 to 4 important paths through the code, written like: player presses jump -> physics update -> collision check -> score saved"],
  "files_to_read": ["up to 8 paths copied EXACTLY from the tree below that best show those features and flows"]}}
Rules:
- files_to_read: real source files (not images, data, lock files or docs), spread across the main features.
- Simple English. Never mention AI, plagiarism or who wrote the code.

Repository: {repo}

FILE TREE:
{tree}

README ({readme_path}):
{readme}

MANIFEST FILES:
{manifests}
"""

# ---------- Step 2: questions about THIS project (one call) ----------
# The skill area is only a hidden tag for the trainer heatmap, picked AFTER the question is written.
QUESTION_PROMPT = """You are a friendly but sharp technical interviewer running a project viva for a college student.
You already studied their project. This is what it is:
{project}

Below are the most important files of THEIR project. Write exactly 5 viva questions, in order, the way a real
technical interviewer asks a candidate about their project: start broad, then go deeper. Follow this order:
1. Overview: what problem this project solves, who uses it, and the main parts (walk me through the project).
   "file": the README or the main entry file.
2. Tech stack: which frontend, backend, database or libraries THEY used (name the real ones from the manifests/files,
   e.g. "You used React with Express..."), why they picked them and what alternative they considered.
   "file": the manifest (package.json, requirements.txt, ...) or the main file that uses them.
3. Main flow: trace one key feature end to end, from the user's action through the files/functions to the result.
4. DEEP: pick one specific function or class in the files below. Ask why it is written that way AND what happens in
   a tricky case (bad input, empty data, two users at once, a failing call). Name the file and the function.
5. DEEP: on a different important function/feature: a failure or edge case, a design trade-off, or how they would
   change the code if users grew 100x or a new requirement came. Name the file and the function.
Rules:
- Questions 3 to 5 each name the exact file and the function/class they are about, on different features.
- Ask "why", "how", "what happens if", "trace". NO definitions, no trivia, no generic textbook questions.
- Questions 1 and 2 may ask about the stack and architecture. In 3 to 5, do not ask about login, authentication,
  deployment, git or security UNLESS that is genuinely one of the main features listed above.
- Simple English. Questions 1 to 3 under 40 words; questions 4 and 5 under 55 words.
- "question_tanglish": the SAME question in Tanglish (Tamil written in English letters), the way a friendly Chennai
  senior would say it out loud, e.g. "Indha login route-la password wrong-a irundha enna nadakkum? Yen ippadi
  check pannirukeenga?". Keep technical words, file names and function names in English (function, route,
  database, class, API, loop, request). Natural spoken Tamil, not word-by-word translation, no Tamil script.
  Phrase guide: "Trace what happens when X" -> "X pannumbodhu enna enna nadakkudhu nu step by step sollunga";
  "What happens if X" -> "X-na enna aagum?"; "Why did you ..." -> "Yen ... pannineenga?"; "How does X ..." -> "X eppadi ...?".
  Use "enna" for what and "eppadi" for how; never "evlavu" (that means how much).
- "feature": the short name of the main feature or flow the question is about (from the list above, 2 to 5 words).
- "skill_area": AFTER writing the question, tag it with the closest ONE of: {areas}. This tag never decides the question.
  Pick the area that really fits each question (data/models/queries -> Databases, screens/UI/rendering -> Frontend,
  routes/requests/endpoints -> APIs, users/sessions/permissions -> Authentication, input checks/secrets -> Security,
  config/servers/background jobs -> Deployment, code layout/design/game or program logic -> Code Structure).
  Do not tag every question the same unless they truly are.

Return ONLY strict JSON, no markdown, in this shape:
[{{"id": 1, "question": "...", "question_tanglish": "...", "file": "path/in/repo.py", "feature": "...", "skill_area": "<closest area from the list>"}}]

Repository: {repo}

FILES:
{files}
"""

SCORE_PROMPT = """You are grading a student's spoken-style answer in a project viva.
The student may write in English, Tamil, or Tanglish (Tamil in English letters). Accept all.

Their project: {project}
Feature asked about: {feature}
File: {file}
Question: {question}
Student's answer: {answer}

Score the answer from 0 to 5 (0 = blank or wrong, 3 = partly right, 5 = clear and correct,
shows they understand WHY). Give a one-line reason. If the score is 3 or below, add ONE
short adaptive follow-up question that probes the gap. The follow-up must stay about this
project's own feature and file named above (not a general topic); otherwise follow_up is null.

Also write model_answer: the correct answer to the question, in 2 to 4 short sentences of plain English,
as a good student would say it about THIS project. Ground it in the project summary, the key flows and
the file named above, and explain the code flow (what calls what, and why). Do not invent function or
variable names you cannot see above; describe the step instead. Do not mention the student or grade them here.

When there is a follow_up, also write follow_up_tanglish: the same follow-up in Tanglish (Tamil written in
English letters, natural spoken style, no Tamil script), keeping technical words, file and function names in
English (function, route, database, class, API). Use "enna" for what, "eppadi" for how, "yen" for why,
"X-na enna aagum?" for "what happens if X". When follow_up is null, follow_up_tanglish is null.

Return ONLY strict JSON, no markdown:
{{"score": 3, "reason": "one line", "follow_up": "question or null", "follow_up_tanglish": "same follow-up in Tanglish or null", "model_answer": "2-4 sentences"}}
"""


def project_text(p):
    """The step-1 understanding as a few plain lines for a prompt ('' when there is none, for old sessions)."""
    if not p:
        return ""
    lines = [f"{p.get('project_name', '')}: {p.get('one_line_summary', '')}",
             f"Type: {p.get('project_type', '')}. Stack: {', '.join(p.get('tech_stack') or [])}.",
             "Main features: " + "; ".join(p.get("main_features") or []),
             "Key flows: " + " | ".join(p.get("key_flows") or [])]
    return "\n".join(lines)


def build_understand_prompt(repo, overview):
    """overview: github_reader.read_overview(). Paths, README and manifests only, no code."""
    manifests = "\n\n".join(f"=== {m['path']} ===\n{m['content']}" for m in overview["manifests"]) or "(none)"
    return UNDERSTAND_PROMPT.format(repo=repo, tree="\n".join(overview["tree"]), readme_path=overview.get("readme_path") or "none",
                                    readme=overview["readme"] or "(no README)", manifests=manifests)


def build_question_prompt(repo, files, project=None):
    """files: [{'path','content'}]. Code goes to the LLM only; it is never stored."""
    blob = "\n\n".join(f"=== {f['path']} ===\n{f['content']}" for f in files)
    return QUESTION_PROMPT.format(areas=AREAS_TEXT, repo=repo, files=blob,
                                  project=project_text(project) or "(not available: read the files below)")


def build_score_prompt(q, answer, project=None):
    return SCORE_PROMPT.format(project=project_text(project).replace("\n", " ") or "(not available)",
                               feature=q.get("feature") or q["skill_area"], file=q["file"],
                               question=q["question"], answer=json.dumps(answer)[1:-1])


# ---------- One-click training plan (trainer dashboard) ----------
# Input: the batch name and its 3 weakest skill areas (batch average %, and how many students scored below 50%).
# Output: ONE strict JSON object (shape below). The plan must teach students to UNDERSTAND their own code flow
# (trace a request, explain why, say what happens if). It must never talk about AI detection or "write it yourself".
TRAINING_PLAN_PROMPT = """You are a placement trainer designing ONE ready-to-run training session for a college batch.
The batch took a project viva (questions about their own code). Today most students build projects with AI help, and that is fine.
Your goal is to build UNDERSTANDING of code flow, not to check who typed the code.

Batch: {batch}
Weakest skill areas (batch average score, students below 50%):
{weak}

For EACH weak area above, write a plan section. Rules:
- Teach code-flow understanding: trace one request through routes, models and auth; explain WHY each step exists; ask what happens if a step fails.
- NEVER mention AI detection, plagiarism, or telling students to write code themselves. Never judge how the code was produced.
- "why_weak": one plain sentence that uses the real numbers given above.
- "goal": one sentence, what a student can do after this block.
- "topics": 3 or 4 short teaching points.
- "hands_on": a lab with a "title", 3 to 5 imperative "steps" the student does on THEIR OWN project, and "minutes" (integer, 20 to 45).
- "check_questions": exactly 5 questions, each starting "Why" or "What happens if". No definitions.
- "resources": 2 or 3 generic study pointers (a doc name, a cheat sheet name). Do NOT invent URLs.
- Simple English, short sentences.

Return ONLY strict JSON, no markdown, in this shape:
{{"title": "...", "duration_minutes": 120,
  "areas": [{{"skill_area": "Authentication", "why_weak": "...", "goal": "...", "topics": ["...", "...", "..."],
             "hands_on": {{"title": "...", "steps": ["...", "...", "..."], "minutes": 30}},
             "check_questions": ["...", "...", "...", "...", "..."], "resources": ["...", "..."]}}]}}
"""


def build_plan_prompt(batch_name, weak):
    """weak: [{'area','pct','below50','total'}] -> the full prompt text."""
    lines = "\n".join(f"- {w['area']}: {w['pct']}% average, {w['below50']} of {w['total']} students below 50%"
                      for w in weak)
    return TRAINING_PLAN_PROMPT.format(batch=batch_name, weak=lines)
