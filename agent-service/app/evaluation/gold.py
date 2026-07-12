from __future__ import annotations

"""Gold-hint pass/fail checks for eval questions (fact-based, not LLM-judge)."""

import csv
import re
from pathlib import Path

from pydantic import BaseModel

EVAL_DATA_DIR = Path(__file__).resolve().parents[2] / "eval_data"
DEFAULT_GOLD_HINTS = EVAL_DATA_DIR / "dpr_gold_hints.csv"


class GoldCheckResult(BaseModel):
    qid: str
    passed: bool
    expected_core_facts: str
    reject_if: str
    missing_facts: list[str]
    reject_triggered: bool
    notes: str


def load_gold_hints(path: Path | None = None) -> dict[str, dict[str, str]]:
    sheet = path or DEFAULT_GOLD_HINTS
    if not sheet.exists():
        raise FileNotFoundError(f"Gold hints not found: {sheet}")
    with sheet.open("r", newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        return {(row.get("qid") or "").strip(): row for row in reader if (row.get("qid") or "").strip()}


def _fact_clauses(expected_core_facts: str) -> list[str]:
    """Split expected facts on semicolons; keep clauses with enough substance."""
    parts = [part.strip() for part in expected_core_facts.split(";")]
    return [part for part in parts if len(part) > 12]


def _clause_present(clause: str, answer: str) -> bool:
    """
    Heuristic presence check: keyword overlap between clause and answer.

    Intentionally simple — gold hints are regression signals, not perfect NLP.
    """
    answer_l = answer.lower()
    tokens = [tok for tok in re.findall(r"[a-z0-9]{4,}", clause.lower()) if tok not in _STOPWORDS]
    if not tokens:
        return False
    hits = sum(1 for tok in tokens if tok in answer_l)
    return hits >= max(2, len(tokens) // 3)


_STOPWORDS = {
    "that",
    "this",
    "with",
    "from",
    "into",
    "over",
    "where",
    "which",
    "their",
    "there",
    "about",
    "paper",
    "using",
    "include",
    "includes",
    "least",
    "one",
    "more",
    "than",
}


def check_gold(qid: str, answer: str, hints: dict[str, dict[str, str]] | None = None) -> GoldCheckResult:
    """Return pass/fail for a single answer against gold hints for qid."""
    hint_map = hints or load_gold_hints()
    row = hint_map.get(qid.strip().upper()) or hint_map.get(qid.strip())
    if row is None:
        return GoldCheckResult(
            qid=qid,
            passed=False,
            expected_core_facts="",
            reject_if="",
            missing_facts=[],
            reject_triggered=False,
            notes=f"No gold hints for qid={qid}",
        )

    expected = (row.get("expected_core_facts") or "").strip()
    reject_if = (row.get("reject_if") or "").strip()
    answer_l = answer.lower()

    reject_triggered = bool(reject_if) and any(
        phrase.strip().lower() in answer_l
        for phrase in reject_if.split(";")
        if len(phrase.strip()) > 8
    )

    missing: list[str] = []
    for clause in _fact_clauses(expected):
        if not _clause_present(clause, answer):
            missing.append(clause)

    passed = not reject_triggered and len(missing) == 0
    notes = "All core fact clauses matched." if passed else "One or more core facts missing or reject rule hit."
    return GoldCheckResult(
        qid=qid,
        passed=passed,
        expected_core_facts=expected,
        reject_if=reject_if,
        missing_facts=missing,
        reject_triggered=reject_triggered,
        notes=notes,
    )
