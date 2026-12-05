"""LLM prompts for the trainer extras. Edit wording here; no prompt text lives anywhere else."""
import json

from models import SKILL_AREAS

MISCONCEPTION_PROMPT = """You help a trainer find COMMON MISCONCEPTIONS in a batch of students.
Below are low-scoring viva answers (score 2 or less out of 5) from the batch "{batch}".
The students explain their OWN project code; answers may be English, Tamil or Tanglish.

Group the answers that share the same wrong belief into named misconceptions.
Rules:
- Use ONLY the answer ids given. One answer can belong to one misconception only.
- Skill area must be one of: {areas}.
- "claim" finishes the sentence "N students think ..." (lowercase, under 14 words).
- "fix" is ONE short sentence telling the trainer what to demonstrate or teach.
- Do not mention AI, cheating or who wrote the code. Judge understanding only.
- At most 2 misconceptions per skill area. Skip answers that are just blank or off topic.

Return ONLY strict JSON, no markdown:
{{"clusters": [{{"skill_area": "Security", "claim": "...", "fix": "...", "answer_ids": [1, 4, 7]}}]}}

ANSWERS:
{answers}
"""


def build_misconception_prompt(batch_name, answers):
    """answers: [{'id','area','q','a'}] -> the prompt text."""
    lines = [json.dumps({"id": a["id"], "skill_area": a["area"], "question": a["q"][:200], "answer": a["a"][:300]},
                        ensure_ascii=False) for a in answers[:80]]
    return MISCONCEPTION_PROMPT.format(batch=batch_name, areas=", ".join(SKILL_AREAS), answers="\n".join(lines))
