"""
Side-by-side comparison: linear RAG pipelines (Method A, Method B) vs the
agentic POST /ask path (Deep Agent graph via ask_via_graph — this is what
production :8000 now serves; there is no separate :8001 standalone server).

Run from agent-service/ with NO uvicorn servers holding qdrant_data:

    .venv\\Scripts\\python.exe scripts/compare_ask_paths.py --qid Q3

Or a free-form question:

    .venv\\Scripts\\python.exe scripts/compare_ask_paths.py --query "What datasets does DPR evaluate on?"
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from agentic_rag.invoke import ask_via_graph
from app.agents.qa import answer_question, answer_question_sentence_window
from app.evaluation.compare import _evaluate_one
from app.evaluation.gold import check_gold, load_gold_hints
from app.evaluation.questions import load_eval_questions


def _top_score(result) -> float:
    return result.sources[0].score if result.sources else 0.0


def _preview(answer: str, limit: int = 220) -> str:
    text = (answer or "").replace("\n", " ").strip()
    return text if len(text) <= limit else text[: limit - 1] + "…"


def run_comparison(query: str, qid: str | None, arxiv_id: str, k: int) -> dict:
    method_a = answer_question(query, k, arxiv_id)
    method_b = answer_question_sentence_window(query, k, arxiv_id)
    agentic = ask_via_graph(query, k=k, arxiv_id=arxiv_id)

    judge_a = _evaluate_one(qid or "CUSTOM", query, "A", "Naive RAG", answer_question, arxiv_id, k)
    judge_b = _evaluate_one(qid or "CUSTOM", query, "B", "Sentence-window", answer_question_sentence_window, arxiv_id, k)

    b_wins = (
        judge_b.groundedness + judge_b.context_relevance + judge_b.answer_relevance
        > judge_a.groundedness + judge_a.context_relevance + judge_a.answer_relevance
    )
    winner = "B" if b_wins else "A"

    gold_a = check_gold(qid, method_a.answer) if qid else None
    gold_b = check_gold(qid, method_b.answer) if qid else None
    winner_gold = gold_b if winner == "B" else gold_a

    return {
        "query": query,
        "qid": qid,
        "arxiv_id": arxiv_id,
        "method_a": {
            "label": "Naive RAG (linear pipeline, Method A)",
            "top_score": round(_top_score(method_a), 3),
            "source_count": len(method_a.sources),
            "answer_preview": _preview(method_a.answer),
            "judge": {
                "groundedness": judge_a.groundedness,
                "context_relevance": judge_a.context_relevance,
                "answer_relevance": judge_a.answer_relevance,
            },
            "gold_pass": gold_a.passed if gold_a else None,
        },
        "method_b": {
            "label": "Sentence-window (Method B)",
            "top_score": round(_top_score(method_b), 3),
            "source_count": len(method_b.sources),
            "answer_preview": _preview(method_b.answer),
            "judge": {
                "groundedness": judge_b.groundedness,
                "context_relevance": judge_b.context_relevance,
                "answer_relevance": judge_b.answer_relevance,
            },
            "gold_pass": gold_b.passed if gold_b else None,
        },
        "agentic": {
            "label": "Agentic (production :8000 POST /ask path)",
            "top_score": round(_top_score(agentic), 3),
            "source_count": len(agentic.sources),
            "answer_preview": _preview(agentic.answer),
            "matches_method_a_answer": method_a.answer.strip() == agentic.answer.strip(),
        },
        "winner_by_judge": winner,
        "gold_on_winner": winner_gold.model_dump() if winner_gold else None,
        "quality_note": _quality_note(winner, judge_a, judge_b, winner_gold),
    }


def _quality_note(winner, judge_a, judge_b, gold) -> str:
    chosen = judge_b if winner == "B" else judge_a
    label = "Sentence-window retrieval (Method B)" if winner == "B" else "Naive RAG (Method A)"
    gold_bit = ""
    if gold is not None:
        gold_bit = f" Gold check: {'PASS' if gold.passed else 'FAIL'}."
    return (
        f"Displayed answer would use {label}. "
        f"Judge scores — groundedness {chosen.groundedness}, "
        f"context relevance {chosen.context_relevance}, "
        f"answer relevance {chosen.answer_relevance}.{gold_bit}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare ask paths and retrieval methods.")
    parser.add_argument("--qid", default=argparse.SUPPRESS, help="Eval question id (Q1–Q10)")
    parser.add_argument("--query", default=None, help="Override question text")
    parser.add_argument("--arxiv-id", default="2004.04906")
    parser.add_argument("--k", type=int, default=5)
    args = parser.parse_args()

    if args.query:
        query = args.query
        qid = getattr(args, "qid", None)
    else:
        requested_qid = getattr(args, "qid", "Q3")
        questions = load_eval_questions(question_ids=[requested_qid], max_questions=1)
        if not questions:
            raise SystemExit(f"No question found for qid={requested_qid}")
        qid, query = questions[0]

    load_gold_hints()  # fail fast if missing
    report = run_comparison(query, qid, args.arxiv_id, args.k)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
