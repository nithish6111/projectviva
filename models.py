"""Database models (SQLAlchemy) and the ONE fixed list of skill areas.

Privacy: we store only questions, answers and scores. Repo code is never saved.
"""
import json
import uuid
from datetime import datetime

from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import inspect, text

db = SQLAlchemy()

# The fixed skill-area list. Every other module imports this constant.
SKILL_AREAS = [
    "Authentication", "Databases", "APIs", "Git",
    "Deployment", "Security", "Frontend", "Code Structure",
]


class Trainer(db.Model):
    """A trainer who may open the trainer pages. Made with: python create_trainer.py.
    Only a salted hash of the password is stored (werkzeug.security), never the password."""
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    email = db.Column(db.String(200), unique=True, nullable=False)   # stored lower-case
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class Batch(db.Model):
    """A training batch, e.g. INNOVEL-PFS-Dec26."""
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), unique=True, nullable=False)
    students = db.relationship("Student", backref="batch", order_by="Student.name")


class Student(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    batch_id = db.Column(db.Integer, db.ForeignKey("batch.id"), nullable=False)
    sessions = db.relationship("VivaSession", backref="student",
                               order_by="VivaSession.round_no")


class VivaSession(db.Model):
    """One viva attempt. round_no: 1 = baseline, 2 = after training."""
    id = db.Column(db.String(32), primary_key=True, default=lambda: uuid.uuid4().hex)
    student_id = db.Column(db.Integer, db.ForeignKey("student.id"), nullable=False)
    repo_url = db.Column(db.String(300), default="")
    round_no = db.Column(db.Integer, default=1)
    status = db.Column(db.String(20), default="in_progress")  # or "done"
    current_index = db.Column(db.Integer, default=0)          # which question is shown
    source = db.Column(db.String(10), default="ai")           # always "ai" (kept for old databases)
    consent = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    # What the AI understood the project to be (step 1, JSON): name, one_line_summary, project_type, tech_stack,
    # main_features, key_flows, files_to_read (paths only). Never any code. Empty for older sessions.
    project_json = db.Column(db.Text)
    # Whole-viva time limit (app.VIVA_SECONDS), set when the session is made; NULL = older session, not timed.
    time_limit = db.Column(db.Integer)
    started_at = db.Column(db.DateTime)   # UTC moment the student first saw question 1; NULL until then
    questions = db.relationship("Question", backref="session", order_by="Question.idx",
                                cascade="all, delete-orphan")
    scores = db.relationship("SkillScore", backref="session", cascade="all, delete-orphan")

    def skill_pcts(self):
        """{skill_area: percent or None} from the saved SkillScore rows."""
        got = {s.skill_area: s.pct for s in self.scores}
        return {a: got.get(a) for a in SKILL_AREAS}

    def overall(self):
        """Overall readiness % = mean of the assessed skill areas."""
        vals = [v for v in self.skill_pcts().values() if v is not None]
        return round(sum(vals) / len(vals)) if vals else 0

    def project(self):
        """The step-1 project understanding as a dict, or None (older sessions, or unreadable JSON)."""
        try:
            data = json.loads(self.project_json) if self.project_json else None
        except ValueError:
            return None
        return data if isinstance(data, dict) else None


class Question(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(db.String(32), db.ForeignKey("viva_session.id"), nullable=False)
    idx = db.Column(db.Integer, nullable=False)
    text = db.Column(db.Text, nullable=False)
    file = db.Column(db.String(200), default="")
    skill_area = db.Column(db.String(40), nullable=False)   # hidden tag for the trainer heatmap only
    feature = db.Column(db.String(80))       # the project feature this question is about (shown to the student)
    answer = db.Column(db.Text)
    score = db.Column(db.Integer)            # 0-5, None until answered
    reason = db.Column(db.Text)
    follow_up = db.Column(db.Text)           # only when score <= 3
    follow_up_answer = db.Column(db.Text)
    model_answer = db.Column(db.Text)        # correct answer written in the same AI call that scores; None for old rows
    text_tanglish = db.Column(db.Text)       # the question in Tanglish, same AI call as the questions; None = English only
    follow_up_tanglish = db.Column(db.Text)  # the follow-up in Tanglish, same AI call as the score; None = English only


class SkillScore(db.Model):
    """Per-session percentage for one skill area (0-100), computed by finalize_session."""
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(db.String(32), db.ForeignKey("viva_session.id"), nullable=False)
    skill_area = db.Column(db.String(40), nullable=False)
    pct = db.Column(db.Integer, nullable=False)


# Columns added after the first release. db.create_all() makes new TABLES but never adds a column to an existing
# table, so ensure_columns() adds any missing one with ALTER TABLE (existing rows keep their data, new column = NULL).
NEW_COLUMNS = [("viva_session", "project_json", "TEXT"), ("question", "feature", "VARCHAR(80)"),
               ("question", "model_answer", "TEXT"), ("question", "text_tanglish", "TEXT"),
               ("question", "follow_up_tanglish", "TEXT"), ("viva_session", "time_limit", "INTEGER"),
               ("viva_session", "started_at", "DATETIME")]


def ensure_columns():
    """Call inside an app context, after db.create_all(). Safe to run on every start."""
    insp = inspect(db.engine)
    for table, column, sql_type in NEW_COLUMNS:
        if table in insp.get_table_names() and column not in {c["name"] for c in insp.get_columns(table)}:
            with db.engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {sql_type}"))


def finalize_session(session):
    """Turn answered questions into SkillScore rows (avg score / 5 * 100)."""
    SkillScore.query.filter_by(session_id=session.id).delete()
    by_area = {}
    for q in session.questions:
        if q.score is not None:
            by_area.setdefault(q.skill_area, []).append(q.score)
    for area, scores in by_area.items():
        pct = round(sum(scores) / len(scores) / 5 * 100)
        db.session.add(SkillScore(session_id=session.id, skill_area=area, pct=pct))
    session.status = "done"
    db.session.commit()
