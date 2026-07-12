"""Gold-hint regression checks."""
from __future__ import annotations

from app.evaluation.gold import check_gold, load_gold_hints


def test_gold_q3_passes_on_dataset_answer():
    hints = load_gold_hints()
    answer = (
        "DPR evaluates on Natural Questions, TriviaQA, WebQuestions, and CuratedTREC "
        "with retrieval accuracy reported in the main results tables."
    )
    result = check_gold("Q3", answer, hints)
    assert result.passed is True
    assert result.missing_facts == []


def test_gold_q3_fails_when_benchmarks_missing():
    hints = load_gold_hints()
    answer = "DPR is a dense retrieval method for open-domain QA."
    result = check_gold("Q3", answer, hints)
    assert result.passed is False
    assert result.missing_facts
