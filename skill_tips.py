"""Fixed, hand-written study advice per skill area (not AI output, not scores).
REVISE_TIPS: one line per area on the student's report ("3 things to revise").
TRAINING_RECS: one line per area on the trainer's "Top 3 weaknesses" cards.
The areas match models.SKILL_AREAS exactly."""

REVISE_TIPS = {
    "Authentication": "Revise password hashing, sessions vs JWT, and login rate limiting.",
    "Databases": "Revise table relationships, indexes, and what a transaction protects.",
    "APIs": "Revise HTTP methods, status codes and validating request bodies.",
    "Git": "Revise branching, .gitignore, and how to revert a pushed commit.",
    "Deployment": "Revise environment variables, a production run command, and rollbacks.",
    "Security": "Revise SQL injection, XSS, secrets handling and access checks.",
    "Frontend": "Revise responsive layout, loading/error states and form validation.",
    "Code Structure": "Revise splitting routes, models and helpers into clear modules.",
}
TRAINING_RECS = {
    "Authentication": "Run a 2-hour hands-on lab: build login with hashed passwords and sessions.",
    "Databases": "Schedule a SQL + ORM workshop: schema design, indexes, joins, transactions.",
    "APIs": "Do a REST design clinic: status codes, validation, error responses.",
    "Git": "Run a Git rescue session: branches, merge conflicts, revert and reset.",
    "Deployment": "Deploy one small app together end to end, with env variables and logs.",
    "Security": "Hold an OWASP Top 10 attack-and-fix session on a deliberately weak app.",
    "Frontend": "Run a responsive UI sprint: layout, forms, loading and error states.",
    "Code Structure": "Review one real project together and refactor it into clean modules.",
}


# Files a CODE question may point at: real source files plus dependency/package files.
# Docs (.md, .rst, .txt notes...) are never used for code questions.
