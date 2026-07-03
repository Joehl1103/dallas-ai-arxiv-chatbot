from __future__ import annotations

"""Side-by-side Method A vs Method B evaluation with RAG judge metrics."""

import time
from typing import Callable

from pydantic import BaseModel, Field

from app.agents.qa import AskResult, answer_question, answer_question_sentence_window
from app.evaluation.judge import (
    judge_answer_relevance,
    judge_context_relevance,
    judge_groundedness,
)
from app.evaluation.llm_stats import score_label


class QuestionEvalRecord(BaseModel):
    qid: str
    question: str
    method: str
    method_label: str
    answer: str
    latency_sec: float
    tokens: int
    groundedness: float
    context_relevance: float
    answer_relevance: float
    groundedness_label: str
    context_relevance_label: str
    answer_relevance_label: str


class MethodLeaderboard(BaseModel):
    method: str
    method_label: str
    records: int
    avg_latency_sec: float
    total_tokens: int
    total_cost_usd: float
    groundedness: float
    context_relevance: float
    answer_relevance: float
    groundedness_label: str
    context_relevance_label: str
    answer_relevance_label: str


class CompareEvalResult(BaseModel):
    arxiv_id: str
    question_count: int
    methods: list[MethodLeaderboard]
    records: list[QuestionEvalRecord]


AskFn = Callable[[str, int, str | None], AskResult]

METHODS: dict[str, tuple[str, AskFn]] = {
    "A": ("Naive RAG", answer_question),
    "B": ("Sentence-window retrieval", answer_question_sentence_window),
}


def run_method_comparison(
    questions: list[tuple[str, str]],
    arxiv_id: str,
    k: int = 5,
    cost_per_1k_tokens_usd: float = 0.0,
) -> CompareEvalResult:
    """Run both methods on the same questions and aggregate judge metrics."""
    records: list[QuestionEvalRecord] = []

    for qid, question in questions:
        for method_code, (method_label, ask_fn) in METHODS.items():
            records.append(
                _evaluate_one(
                    qid=qid,
                    question=question,
                    method_code=method_code,
                    method_label=method_label,
                    ask_fn=ask_fn,
                    arxiv_id=arxiv_id,
                    k=k,
                )
            )

    methods = [
        _aggregate_method(records, method_code, method_label, cost_per_1k_tokens_usd)
        for method_code, (method_label, _) in METHODS.items()
    ]
    return CompareEvalResult(
        arxiv_id=arxiv_id,
        question_count=len(questions),
        methods=methods,
        records=records,
    )


def _evaluate_one(
    qid: str,
    question: str,
    method_code: str,
    method_label: str,
    ask_fn: AskFn,
    arxiv_id: str,
    k: int,
) -> QuestionEvalRecord:
    start = time.perf_counter()
    result = ask_fn(question, k, arxiv_id)
    latency_sec = time.perf_counter() - start

    contexts = [source.text for source in result.sources if source.text]
    tokens = 0

    groundedness, t1 = judge_groundedness(question, result.answer, contexts)
    tokens += t1
    context_relevance, t2 = judge_context_relevance(question, contexts)
    tokens += t2
    answer_relevance, t3 = judge_answer_relevance(question, result.answer)
    tokens += t3

    return QuestionEvalRecord(
        qid=qid,
        question=question,
        method=method_code,
        method_label=method_label,
        answer=result.answer,
        latency_sec=round(latency_sec, 2),
        tokens=tokens,
        groundedness=round(groundedness, 2),
        context_relevance=round(context_relevance, 2),
        answer_relevance=round(answer_relevance, 2),
        groundedness_label=score_label(groundedness),
        context_relevance_label=score_label(context_relevance),
        answer_relevance_label=score_label(answer_relevance),
    )


def _aggregate_method(
    records: list[QuestionEvalRecord],
    method_code: str,
    method_label: str,
    cost_per_1k_tokens_usd: float,
) -> MethodLeaderboard:
    method_records = [record for record in records if record.method == method_code]
    count = len(method_records)
    if count == 0:
        return MethodLeaderboard(
            method=method_code,
            method_label=method_label,
            records=0,
            avg_latency_sec=0.0,
            total_tokens=0,
            total_cost_usd=0.0,
            groundedness=0.0,
            context_relevance=0.0,
            answer_relevance=0.0,
            groundedness_label="low",
            context_relevance_label="low",
            answer_relevance_label="low",
        )

    total_tokens = sum(record.tokens for record in method_records)
    avg_latency = sum(record.latency_sec for record in method_records) / count
    groundedness = sum(record.groundedness for record in method_records) / count
    context_relevance = sum(record.context_relevance for record in method_records) / count
    answer_relevance = sum(record.answer_relevance for record in method_records) / count

    return MethodLeaderboard(
        method=method_code,
        method_label=method_label,
        records=count,
        avg_latency_sec=round(avg_latency, 2),
        total_tokens=total_tokens,
        total_cost_usd=round((total_tokens / 1000.0) * cost_per_1k_tokens_usd, 4),
        groundedness=round(groundedness, 2),
        context_relevance=round(context_relevance, 2),
        answer_relevance=round(answer_relevance, 2),
        groundedness_label=score_label(groundedness),
        context_relevance_label=score_label(context_relevance),
        answer_relevance_label=score_label(answer_relevance),
    )
