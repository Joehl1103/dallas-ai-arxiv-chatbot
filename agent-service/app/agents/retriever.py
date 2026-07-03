from __future__ import annotations

"""
Retriever module for question-time retrieval.

Input:
    query text (+ optional arxiv_id filter)
Output:
    Ranked RetrievedChunk records with payload + score.
"""

from dataclasses import dataclass
from typing import Any

from app.providers.factory import get_embedder
from app.vectorstore import search_chunks


@dataclass(frozen=True)
class RetrievedChunk:
    chunk_id: str
    score: float
    text: str
    title: str
    arxiv_id: str
    section: str
    chunk_index: int
    sentence_text: str = ""


def retrieve_chunks(
    query: str,
    k: int = 5,
    arxiv_id: str | None = None,
) -> list[RetrievedChunk]:
    """
    Retrieve top-k chunks for a query from the `papers` collection.

    Example:
        chunks = retrieve_chunks(
            query="What problem does DPR solve?",
            k=5,
            arxiv_id="2004.04906",
        )
    """
    normalized_query = query.strip()
    if not normalized_query:
        return []

    query_vectors = get_embedder().embed([normalized_query])
    if not query_vectors:
        raise ValueError("Embedding provider returned no vector for the query.")
    query_vector = query_vectors[0]
    if not query_vector:
        raise ValueError("Embedding provider returned an empty query vector.")

    hits = search_chunks(
        query_vector=query_vector,
        limit=k,
        arxiv_id=arxiv_id,
    )
    chunks = [_to_retrieved_chunk(hit.id, hit.score, hit.payload) for hit in hits]
    return chunks[:k]


def _to_retrieved_chunk(point_id: Any, score: float, payload: dict[str, Any] | None) -> RetrievedChunk:
    raw_payload = payload or {}
    return RetrievedChunk(
        chunk_id=str(point_id),
        score=float(score),
        text=str(raw_payload.get("text", "")),
        title=str(raw_payload.get("title", "")),
        arxiv_id=str(raw_payload.get("arxiv_id", "")),
        section=str(raw_payload.get("section", "")),
        chunk_index=int(raw_payload.get("chunk_index", -1)),
    )
