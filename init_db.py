"""Create the ProjectViva database tables (safe to run again: existing data is kept).

    python init_db.py                               # just make the tables
    python init_db.py --batch INNOVEL-PFS-Dec26     # ...and add an empty batch (repeat --batch for more)

Trainers can also create batches from the dashboard ("New batch" on /trainer).
This script does not need SECRET_KEY or an AI key."""
import argparse
import os

from flask import Flask

from models import Batch, db, ensure_columns

BASE = os.path.dirname(os.path.abspath(__file__))
DB_URI = "sqlite:///" + os.path.join(BASE, "projectviva.db")   # same file app.py uses


def make_db_app():
    """A tiny Flask app that only knows the database (used by init_db.py and create_trainer.py)."""
    app = Flask(__name__)
    app.config["SQLALCHEMY_DATABASE_URI"] = DB_URI
    db.init_app(app)
    return app


def main():
    parser = argparse.ArgumentParser(description="Create ProjectViva tables and, optionally, empty batches.")
    parser.add_argument("--batch", action="append", default=[], metavar="NAME", help="batch name to create (unique)")
    args = parser.parse_args()
    with make_db_app().app_context():
        db.create_all()
        ensure_columns()   # adds columns from newer versions to an existing database
        print("Tables ready in projectviva.db")
        for raw in args.batch:
            name = " ".join(raw.split())[:80]
            if len(name) < 3:
                print(f"Skipped '{raw}': a batch name needs at least 3 characters.")
            elif Batch.query.filter(db.func.lower(Batch.name) == name.lower()).first():
                print(f"Batch {name} already exists.")
            else:
                db.session.add(Batch(name=name))
                db.session.commit()
                print(f"Created empty batch {name}")


if __name__ == "__main__":
    main()
