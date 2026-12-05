# ProjectViva — brief from the human (verbatim requirements, 2026-12-04)

Build a working prototype of "ProjectViva" for a college ideathon demo. Simple, reliable, buildable in 1–2 days.

## Product
ProjectViva: from individual AI practice to institute-wide placement readiness.
Core idea: "Find what the whole batch doesn't know. Prove the training fixed it."

Two users:
1. Student: pastes a public GitHub repo URL and takes an AI "viva" about their own project.
2. Trainer: sees a batch-level readiness heatmap by skill area, and a before vs after comparison across viva rounds.

## Tech stack
- Backend: Python + Flask, SQLite (via SQLAlchemy)
- Frontend: Jinja templates + Tailwind CSS (CDN) + Chart.js (CDN)
- AI: one wrapper module `llm.py` that calls an LLM API using an API key from `.env`. Support Gemini or OpenAI, chosen by env variable.
- GitHub: public GitHub REST API (no login) to read repo files

## Skill areas (fixed list, used everywhere)
Authentication, Databases, APIs, Git, Deployment, Security, Frontend, Code Structure

## Feature 1: Student viva
1. Student enters name, batch and public GitHub repo URL.
2. Backend fetches the repo tree, picks up to 8 important files (README, models, views/routes, auth, settings, package/requirements files) and keeps each file under ~150 lines.
3. The LLM generates 5 questions specific to THIS code. Each question names the exact file or function it refers to; is tagged with ONE skill area from the fixed list; asks "why" or "what happens if", not definitions. Return strict JSON: [{"id","question","file","skill_area"}]
4. Show one question at a time. Student types an answer (English or Tanglish both allowed).
5. After each answer, the LLM scores it 0–5 with a one-line reason and asks ONE adaptive follow-up if the score is 3 or below. Return strict JSON: {"score","reason","follow_up" or null}
6. At the end, show a Readiness Report: overall %, score per skill area (bar chart), weak areas, and 3 concrete things to revise.
7. Save results with a round number (Round 1 = baseline, Round 2 = after training).

## Feature 2: Trainer dashboard
- Select a batch.
- Heatmap/table: students (rows) × skill areas (columns), coloured red/amber/green.
- Batch summary: average readiness per skill area, e.g. "Authentication: 38% ready".
- "Top 3 batch weaknesses" box with a training recommendation for each.
- Before vs after chart: Round 1 vs Round 2 per skill area (grouped bar chart), with improvement shown as +X%.
- Student list linking to each student's report.

## Demo safety (very important)
- Seed script `seed.py`: batch "INNOVEL-PFS-Dec26" with 30 fake students and realistic Round 1 and Round 2 scores (e.g. Authentication 38% → 74%, Databases 52% → 70%, APIs 81% → 86%).
- DEMO_MODE env flag: if the LLM or GitHub API fails or times out (8s), fall back to pre-cached questions and scores so the demo never breaks on stage.
- A loading state with "Reading your code..." while questions generate.

## Privacy
- Only public repos. Don't store code, only questions, answers and scores.
- Consent checkbox before starting the viva.

## Pages
/ (landing with tagline + two buttons: Student / Trainer)
/student/start, /student/viva/<session_id>, /student/report/<session_id>
/trainer, /trainer/batch/<batch_id>

## Design
Clean, modern, red and white accent (event theme), large readable fonts for projector display, mobile-friendly.

## Deliverables
1. Full project folder and every file's complete code
2. requirements.txt and .env.example
3. README with step-by-step run instructions for Windows
4. The exact LLM prompts in a separate `prompts.py`

## Constraints
- Simple: no auth system, no Docker, no React.
- Must run with `pip install -r requirements.txt`, `python seed.py`, `python app.py`.
- Comment the code clearly; the human must be able to explain every part in Q&A.
