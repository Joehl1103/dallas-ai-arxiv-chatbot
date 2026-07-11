from __future__ import annotations

"""Pre-gate retrieval peek — for threshold tuning without calling the LLM."""

from pydantic import BaseModel

from app.agents.gate import Intent, classify_intent
from app.agents.retriever import retrieve_chunks
from app.agents.retriever_sentence_window import retrieve_sentence_window_chunks
from app.settings import get_settings


class RetrievalPeekResult(BaseModel):
    query: str
    method: str
    top_score: float | None
    scores: list[float]
    gate1_intent: str
    gate2_decision: str
    would_call_llm: bool
    min_retrieval_score: float
    gray_zone_upper: float


def peek_retrieval_score(
    query: str,
    k: int = 5,
    method: str = "sentence-window",
    arxiv_id: str | None = None,
) -> RetrievalPeekResult:
    """
    Run retrieval only (no LLM) and predict whether gates would block.

    Thresholds are per-method: section uses min_retrieval_score/gray_zone_upper,
    sentence-window uses the _b pair (each measured on its own collection).

    gate2_decision values:
        pass            — score >= gray_upper
        gray_zone       — min_score <= score < gray_upper
        out_of_corpus   — score < min_score
        no_chunks       — nothing retrieved
    """
    settings = get_settings()
    intent = classify_intent(query)

    if method == "section":
        chunks = retrieve_chunks(query=query, k=k, arxiv_id=arxiv_id)
        min_score, gray_upper = settings.min_retrieval_score, settings.gray_zone_upper
    elif method == "sentence-window":
        chunks = retrieve_sentence_window_chunks(query=query, k=k, arxiv_id=arxiv_id)
        min_score, gray_upper = settings.min_retrieval_score_b, settings.gray_zone_upper_b
    else:
        raise ValueError(f"Unknown method: {method!r}. Use 'section' or 'sentence-window'.")

    scores = [chunk.score for chunk in chunks]
    top_score = scores[0] if scores else None

    if intent is Intent.GREETING:
        gate2 = "skipped (gate1 greeting)"
        would_call_llm = False
    elif top_score is None:
        gate2 = "no_chunks"
        would_call_llm = False
    elif top_score < min_score:
        gate2 = "out_of_corpus"
        would_call_llm = False
    elif top_score < gray_upper:
        gate2 = "gray_zone"
        would_call_llm = False
    else:
        gate2 = "pass"
        would_call_llm = True

    return RetrievalPeekResult(
        query=query,
        method=method,
        top_score=top_score,
        scores=scores,
        gate1_intent=intent.value,
        gate2_decision=gate2,
        would_call_llm=would_call_llm,
        min_retrieval_score=min_score,
        gray_zone_upper=gray_upper,
    )
