# ProjectViva

From individual AI practice to institute-wide placement readiness.
**Find what the whole batch doesn't know. Prove the training fixed it.**

Student: pastes a public GitHub repo, takes a 5-question AI viva on their own code, gets a readiness report.
Trainer: sees a batch heatmap, top 3 weaknesses and Round 1 vs Round 2 improvement.

## Run on Windows (step by step)

1. Install Python 3.10+ from python.org (tick "Add Python to PATH").
2. Open Command Prompt in this folder.
3. Create and activate a virtual environment:
   ```
   py -m venv .venv
   .venv\Scripts\activate
   ```
4. Install packages: `pip install -r requirements.txt`
5. Copy the settings file: `copy .env.example .env`, then open `.env` in Notepad and fill in:
   - **SECRET_KEY** (required). Make one with `python -c "import secrets; print(secrets.token_hex(32))"` and paste it after `SECRET_KEY=`.
     It signs the trainer login cookie and the card QR codes. Without it the app refuses to start (outside debug mode).
   - **AI keys** (required for vivas): Gemini is the primary (`LLM_PROVIDER=gemini`, `GEMINI_API_KEY`) and NVIDIA the automatic fallback (`LLM_FALLBACK=nvidia`, `NVIDIA_API_KEY=nvapi-...`, free key from build.nvidia.com, model in `NVIDIA_MODEL`). If Gemini fails, is slower than `LLM_PRIMARY_TIMEOUT` (12 s), hits its daily limit or gives an unusable answer, the same request goes to NVIDIA. `LLM_PROVIDER=openai` + `OPENAI_API_KEY` is also supported.
     Without a key the app still opens, prints a warning, and the Student page shows "The AI is not set up yet".
6. Create the database (keeps existing data, safe to re-run): `python init_db.py`
   Optional, add an empty batch at the same time: `python init_db.py --batch INNOVEL-PFS-Dec26`
7. Create a trainer login (asks for the password twice, 8+ characters, hidden while you type):
   `python create_trainer.py --name "Priya S" --email priya@example.com`
8. Start the app: `python app.py`, then open http://127.0.0.1:5000
9. Trainers: click **Trainer** (or go to `/trainer/login`), log in, and create batches with **New batch**.
   Students: click **Start viva**, type the batch name the trainer gives them, paste a public repo.

(macOS/Linux: `python3 -m venv .venv && source .venv/bin/activate`, `cp .env.example .env`.)

## Trainer login (security in plain words)
- Only trainers can open `/trainer...` pages and `/api/batch/<id>/live`. Logged out, pages redirect to `/trainer/login?next=...`
  (only a path on this site is accepted as `next`) and the API answers `401` JSON. Students never need to log in:
  their report, card, progress, trace and practice pages are reached by their own session link and have no links into trainer pages.
- Passwords are stored as salted hashes (`werkzeug.security`), never as text. Wrong email and wrong password give the same message.
- After login the old session is cleared (a fresh session), the cookie is `HttpOnly` and `SameSite=Lax`, and a login lasts 12 hours.
- Every trainer form (login, logout, question review, must-ask) carries a hidden CSRF token that must match the session.
- 5 wrong logins from one IP within 10 minutes lock that IP out for 10 minutes (kept in memory; a restart clears it).
- There is no sign-up page: trainers are made with `python create_trainer.py`. `app.py` refuses to start if a trainer route ever lacks `@login_required`.

## Flow
1. `/` landing, then **Start viva**: name, batch, a public repo, tick consent. "Reading your code..." appears.
2. Answer 5 questions (English or Tanglish). Scores of 3 or below get one follow-up.
3. Readiness Report: overall %, bar chart per skill area, weak areas, 3 things to revise.
4. **Trainer** (after login) then batch: heatmap (red < 50, amber 50-69, green 70+), per-area averages, top 3 weaknesses
   with training recommendations, Round 1 vs Round 2 chart with +X%. Use the Round 1/2 toggle.
   Empty batches, batches with only Round 1, and no batches at all show a short explanation instead of charts.

## When the AI or GitHub fails
There is no offline mode and nothing is pre-written. If GitHub or the AI fails or takes more than 20 seconds (`LLM_TIMEOUT` in `.env`), the page says
**"Could not reach the AI right now, please try again"** with a **Retry** button (the student's form or answer is kept).
No question, score, plan, trace or misconception is ever made up.

## Live mode (projector + phones)
Judges take a viva on their own phone; the projector dashboard updates as they finish.
1. **Start the server for the network:** `set HOST=0.0.0.0` then `python app.py` (macOS/Linux: `HOST=0.0.0.0 python app.py`). Phones must be on the same Wi-Fi as this PC. If Windows asks, allow Python through the firewall.
2. **Project the dashboard:** log in as a trainer, open the batch, click **Live** (updates every 3 seconds, LIVE pill shows). Click **Show QR fullscreen** so judges can scan it; the URL is also printed under the QR.
3. **Judge scans, takes the viva:** the form opens with batch and round pre-filled; they paste a public repo and answer 5 questions. When they finish, their row slides into the heatmap and table and a toast shows "<name> just finished: <overall>%".

If Wi-Fi drops, the dashboard keeps its last data and the pill says "Reconnecting...". Live is off by default; the toggle stays on if you switch Round in the same tab.

## Training plan
On a batch dashboard, **Generate training plan** (under Top 3 weaknesses) builds a ready-to-run session for those 3 areas: agenda timeline, and per area why it is weak (batch %), goal, topics, a hands-on lab, 5 "why / what happens if" check questions and resources. **Download PDF** uses the browser's print dialog (A4, one area per page). The plan teaches students to trace and explain their own code flow; it never checks who wrote the code.
- Route: `GET /trainer/batch/<id>/plan?round=1|2`. Kept in memory per batch + round (re-opening is instant); **Regenerate** rebuilds it.
- `prompts.py` (`TRAINING_PLAN_PROMPT`), `llm.generate_training_plan()` (20s timeout, strict JSON check). If the AI fails the page offers Retry; with no Round scores yet it explains that the plan needs finished vivas. Closes the loop: the page links to the Live/QR flow for Round 2.

## Voice viva, readiness card, progress
- **Voice answer** (`static/js/voice.js`): on the viva page, the mic button turns speech into text in the answer box using the browser's Web Speech API (`en-IN`, so English and Tanglish both work). Words stream in while speaking, and the student can edit before submitting. ProjectViva never uploads or stores audio (the browser's own speech service does the listening). Chrome, Edge and Safari work; Firefox has no support, so the button is disabled with a tooltip.
- **Placement readiness card**: `/student/card/<session_id>` (finished sessions only) is a one-page card with the score ring, 8 skill bars, top strength, area to improve and a QR code. The QR links to `/verify/<code>`, where the code is a 12-character HMAC of the session id signed with `SECRET_KEY` (nothing stored; change `SECRET_KEY` in `.env` and old codes stop working). "Download PDF" uses the browser print dialog (choose Save as PDF). A bad code shows a "Card not found" page.
- **Progress over time**: `/student/progress/<student_id>` shows Round 1 to Round N per skill area (line chart, table with changes, "improved most" and "still to work on" lines). Linked from the report page and the trainer's student table. A student with one round sees "Take Round 2 to see your progress".

## Files (what to say in Q&A)
| File | Job |
|---|---|
| `app.py` | Flask routes for every page; the viva flow (one question at a time, follow-up when score <= 3); New batch form; Live mode endpoint `/api/batch/<id>/live` (scores only); friendly error pages |
| `auth.py` | Trainer login/logout, `@login_required`, CSRF token, brute-force lockout |
| `models.py` | SQLAlchemy tables (Trainer, Batch, Student, VivaSession, Question, SkillScore) + the single `SKILL_AREAS` list |
| `llm.py` | Only place that calls the AI: Gemini first (`gemini-3.5-flash`), NVIDIA fallback (`nvidia/nemotron-3.5-super-vl-120b-a12b`, thinking off, about 3 s), or OpenAI; plain HTTPS, 20s timeout via `LLM_TIMEOUT`; validates strict JSON; raises `AIError` on any failure |
| `prompts.py`, `prompts_student.py`, `prompts_trainer.py` | The exact LLM prompts |
| `github_reader.py` | Reads a public repo via GitHub REST API: max 8 files, ~150 lines each, 8s timeout, never stored |
| `skill_tips.py` | Fixed, hand-written study advice per skill area (report "things to revise", trainer recommendations). Not scores, not AI output |
| `student_extra.py`, `trainer_extra.py` | Trace the flow + Practice; misconceptions, leaderboard, question review, institute view |
| `init_db.py` | Creates the tables, optionally empty batches |
| `create_trainer.py` | Creates a trainer login from the command line |
| `templates/` | Jinja pages (Tailwind + Chart.js via CDN); `login.html`, `ai_error.html` |

## Privacy
Only public repos. Repo code is sent to the LLM once and never saved; only questions, answers and scores are stored (`projectviva.db`). Consent checkbox is required.
The landing page shows only counts and anonymous rows ("Student 1..6"), never names.
The app checks that students understand their own code flow; it never tries to judge who wrote the code.

## Notes
- The app needs internet for the AI, GitHub, and the Tailwind/Chart.js CDN links.
- A student's skill percentage = average of their 0-5 scores in that area / 5. Only areas covered by their questions appear in their report.
- To start over with an empty database, delete `projectviva.db` (with the app stopped) and run `python init_db.py` again.

## Trainer extras
- `/trainer/batch/<id>/misconceptions?round=N` groups real low answers (score <= 2) into named misconceptions with the AI. No answers yet: an empty state. AI down: Retry.
- `/trainer/batch/<id>/leaderboard` ranks Round 1 to Round 2 improvement, with badges (no bottom list). Needs students with both rounds.
- `/trainer/batch/<id>/review` approve, flag or reword the questions really asked in this batch, set difficulty, add up to 3 must-ask questions (saved in `data/review_<id>.json`; new vivas in that batch end with one).
- `/trainer/institute` compares all batches using real rounds only. Code: `trainer_extra.py`, `prompts_trainer.py`.

## Deploy on Render

1. On render.com sign in with GitHub, then **New > Blueprint** and pick this repo. `render.yaml` sets everything up.
2. Fill the values it asks for: `GEMINI_API_KEY`, `NVIDIA_API_KEY`, and `TRAINER_EMAIL`, `TRAINER_NAME`, `TRAINER_PASSWORD` (8+ characters) for the first trainer login, created at start-up.
3. Free plan: the app sleeps after ~15 minutes idle and the SQLite database resets on each deploy. To keep data, add a disk mounted at `/var/data` and set `DB_PATH=/var/data/projectviva.db`.
