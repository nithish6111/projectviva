"""Create a trainer account (there is no sign-up page on purpose).

    python create_trainer.py --name "Priya S" --email priya@example.com

Asks for the password twice (hidden while typing, at least 8 characters) and stores only its hash.
Run python init_db.py first if the database does not exist yet."""
import argparse
import getpass
import re
import sys

from werkzeug.security import generate_password_hash

from init_db import make_db_app
from models import Trainer, db

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def main():
    parser = argparse.ArgumentParser(description="Create a ProjectViva trainer login.")
    parser.add_argument("--name", required=True, help="trainer's full name (shown in the top bar)")
    parser.add_argument("--email", required=True, help="login email (must be unique)")
    args = parser.parse_args()
    name, email = " ".join(args.name.split())[:80], args.email.strip().lower()
    if not name:
        sys.exit("Please give a name.")
    if not EMAIL_RE.match(email):
        sys.exit("That does not look like an email address.")
    with make_db_app().app_context():
        db.create_all()                                   # makes the trainer table if it is missing
        if Trainer.query.filter_by(email=email).first():
            sys.exit(f"A trainer with email {email} already exists.")
        password = getpass.getpass("Password (8+ characters): ")
        if len(password) < 8:
            sys.exit("Password too short: use at least 8 characters.")
        if getpass.getpass("Type it again: ") != password:
            sys.exit("The two passwords did not match. Nothing was saved.")
        db.session.add(Trainer(name=name, email=email, password_hash=generate_password_hash(password)))
        db.session.commit()
    print(f"Trainer {name} <{email}> created. Log in at /trainer/login")


if __name__ == "__main__":
    main()
