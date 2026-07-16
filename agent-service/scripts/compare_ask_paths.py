"""
Side-by-side comparison: linear RAG pipelines (Method A, Method B) vs the
agentic POST /ask path (Deep Agent graph via ask_via_graph — this is what
production :8000 now serves; there is no separate :8001 standalone server).

Hypothesis (demo suite):
  - broad questions → Method A (section chunks) should win
  - boundary questions → Method B (sentence-window) should win when
    Naive RAG's fixed 1200/200 character cuts split or dilute local context

Run from agent-service/ with NO uvicorn servers holding qdrant_data:

    .venv\\Scripts\\python.exe scripts/compare_ask_paths.py --qid Q3

    .venv\\Scripts\\python.exe scripts/compare_ask_paths.py --suite demo-ab

    .venv\\Scripts\\python.exe scripts/compare_ask_paths.py --suite demo-ab --expect-hypothesis
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from agentic_rag.invoke import ask_via_graph
from app.agents.qa import answer_question, answer_question_sentence_window
from app.evaluation.compare import _evaluate_one
from app.evaluation.gold import check_gold, load_gold_hints
from app.evaluation.questions import load_eval_questions

DEMO_SUITE_PATH = Path(__file__).resolve().parents[1] / "eval_data" / "demo_ab_suite.csv"
HYPOTHESIS_MATCH_THRESHOLD = 0.75


def _top_score(result) -> float:
    return result.sources[0].score if result.sources else 0.0


def _preview(answer: str, limit: int = 220) -> str:
    text = (answer or "").replace("\n", " ").strip()
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _judge_sum(judge) -> float:
    return float(judge.groundedness + judge.context_relevance + judge.answer_relevance)


def run_comparison(
    query: str,
    qid: str | None,
    arxiv_id: str | None,
    k: int,
    *,
    include_agentic: bool = True,
) -> dict:
    method_a = answer_question(query, k, arxiv_id)
    method_b = answer_question_sentence_window(query, k, arxiv_id)

    judge_a = _evaluate_one(
        qid or "CUSTOM", query, "A", "Naive RAG", answer_question, arxiv_id, k
    )
    judge_b = _evaluate_one(
        qid or "CUSTOM",
        query,
        "B",
        "Sentence-window",
        answer_question_sentence_window,
        arxiv_id,
        k,
    )

    b_wins = _judge_sum(judge_b) > _judge_sum(judge_a)
    winner = "B" if b_wins else "A"

    gold_a = check_gold(qid, method_a.answer) if qid else None
    gold_b = check_gold(qid, method_b.answer) if qid else None
    winner_gold = gold_b if winner == "B" else gold_a

    report: dict = {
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
                "sum": round(_judge_sum(judge_a), 3),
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
                "sum": round(_judge_sum(judge_b), 3),
            },
            "gold_pass": gold_b.passed if gold_b else None,
        },
        "winner_by_judge": winner,
        "gold_on_winner": winner_gold.model_dump() if winner_gold else None,
        "quality_note": _quality_note(winner, judge_a, judge_b, winner_gold),
    }

    if include_agentic:
        agentic = ask_via_graph(query, k=k, arxiv_id=arxiv_id)
        report["agentic"] = {
            "label": "Agentic (production :8000 POST /ask path)",
            "top_score": round(_top_score(agentic), 3),
            "source_count": len(agentic.sources),
            "answer_preview": _preview(agentic.answer),
            "matches_method_a_answer": method_a.answer.strip() == agentic.answer.strip(),
        }

    return report


def _quality_note(winner, judge_a, judge_b, gold) -> str:
    chosen = judge_b if winner == "B" else judge_a
    label = (
        "Sentence-window retrieval (Method B)"
        if winner == "B"
        else "Naive RAG (Method A)"
    )
    gold_bit = ""
    if gold is not None:
        gold_bit = f" Gold check: {'PASS' if gold.passed else 'FAIL'}."
    return (
        f"Displayed answer would use {label}. "
        f"Judge scores — groundedness {chosen.groundedness}, "
        f"context relevance {chosen.context_relevance}, "
        f"answer relevance {chosen.answer_relevance}.{gold_bit}"
    )


def load_demo_suite(path: Path = DEMO_SUITE_PATH) -> list[dict[str, str]]:
    if not path.exists():
        raise SystemExit(f"Demo suite not found: {path}")
    with path.open(newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    if not rows:
        raise SystemExit(f"Demo suite is empty: {path}")
    return rows


def run_demo_suite(k: int, expect_hypothesis: bool) -> dict:
    """Run curated broad vs boundary questions; score against the A/B hypothesis."""
    rows = load_demo_suite()
    results: list[dict] = []
    for row in rows:
        qid = (row.get("id") or "").strip()
        qtype = (row.get("type") or "").strip().lower()
        query = (row.get("query") or "").strip()
        expected = (row.get("expected_winner") or "").strip().upper()
        arxiv_raw = (row.get("arxiv_id") or "").strip()
        arxiv_id = arxiv_raw or None
        if not query or expected not in {"A", "B"} or qtype not in {"broad", "boundary"}:
            raise SystemExit(f"Invalid demo suite row: {row}")

        comparison = run_comparison(
            query, qid, arxiv_id, k, include_agentic=False
        )
        actual = comparison["winner_by_judge"]
        match = actual == expected
        results.append(
            {
                "id": qid,
                "type": qtype,
                "expected_winner": expected,
                "actual_winner": actual,
                "hypothesis_match": match,
                "query": query,
                "arxiv_id": arxiv_id,
                "method_a": comparison["method_a"],
                "method_b": comparison["method_b"],
            }
        )

    broad = [r for r in results if r["type"] == "broad"]
    boundary = [r for r in results if r["type"] == "boundary"]

    def _rate(subset: list[dict], winner: str) -> float:
        if not subset:
            return 0.0
        return sum(1 for r in subset if r["actual_winner"] == winner) / len(subset)

    match_rate = (
        sum(1 for r in results if r["hypothesis_match"]) / len(results) if results else 0.0
    )
    summary = {
        "hypothesis": (
            "Method A wins on broad questions; Method B wins on boundary/"
            "local-span questions where fixed-character chunking can split context."
        ),
        "question_count": len(results),
        "hypothesis_match_rate": round(match_rate, 3),
        "broad_a_win_rate": round(_rate(broad, "A"), 3),
        "boundary_b_win_rate": round(_rate(boundary, "B"), 3),
        "threshold": HYPOTHESIS_MATCH_THRESHOLD,
        "passed_threshold": match_rate >= HYPOTHESIS_MATCH_THRESHOLD,
    }

    report = {"suite": "demo-ab", "summary": summary, "results": results}
    if expect_hypothesis and not summary["passed_threshold"]:
        print(json.dumps(report, indent=2))
        raise SystemExit(
            f"Hypothesis match rate {match_rate:.0%} below "
            f"threshold {HYPOTHESIS_MATCH_THRESHOLD:.0%}"
        )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare ask paths and retrieval methods.")
    parser.add_argument("--qid", default=argparse.SUPPRESS, help="Eval question id (Q1–Q10)")
    parser.add_argument("--query", default=None, help="Override question text")
    parser.add_argument("--arxiv-id", default="2004.04906")
    parser.add_argument("--k", type=int, default=5)
    parser.add_argument(
        "--suite",
        choices=["demo-ab"],
        default=None,
        help="Run curated demo suite (broad→A, boundary→B hypothesis)",
    )
    parser.add_argument(
        "--expect-hypothesis",
        action="store_true",
        help="With --suite demo-ab, exit non-zero if match rate is below threshold",
    )
    args = parser.parse_args()

    load_gold_hints()  # fail fast if missing

    if args.suite == "demo-ab":
        report = run_demo_suite(k=args.k, expect_hypothesis=args.expect_hypothesis)
        print(json.dumps(report, indent=2))
        return

    if args.query:
        query = args.query
        qid = getattr(args, "qid", None)
    else:
        requested_qid = getattr(args, "qid", "Q3")
        questions = load_eval_questions(question_ids=[requested_qid], max_questions=1)
        if not questions:
            raise SystemExit(f"No question found for qid={requested_qid}")
        qid, query = questions[0]

    report = run_comparison(query, qid, args.arxiv_id, args.k)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
