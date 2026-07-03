from __future__ import annotations

import csv
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_EVAL_SHEET = PROJECT_ROOT / "ProjectPlan" / "dpr_ab_evaluation_sheet.csv"


def load_eval_questions(
    path: Path | None = None,
    question_ids: list[str] | None = None,
    max_questions: int = 10,
) -> list[tuple[str, str]]:
    """Load unique (qid, question) pairs from the evaluation sheet."""
    sheet_path = path or DEFAULT_EVAL_SHEET
    if not sheet_path.exists():
        raise FileNotFoundError(f"Evaluation sheet not found: {sheet_path}")

    selected = {qid.strip().upper() for qid in question_ids} if question_ids else None
    questions: list[tuple[str, str]] = []
    seen: set[str] = set()

    with sheet_path.open("r", newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            qid = (row.get("qid") or "").strip()
            question = (row.get("question") or "").strip()
            if not qid or not question or qid in seen:
                continue
            if selected and qid.upper() not in selected:
                continue
            seen.add(qid)
            questions.append((qid, question))
            if len(questions) >= max_questions:
                break
    return questions
