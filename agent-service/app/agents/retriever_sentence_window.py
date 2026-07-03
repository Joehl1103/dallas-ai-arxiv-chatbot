from __future__ import annotations

"""
Sentence-window retriever (Method B).

Retrieve by sentence embedding, return expanded window text to the QA layer.
"""

from typing import Any

from app.agents.retriever import RetrievedChunk
from app.providers.factory import get_embedder
from app.vectorstore import COLLECTION_SENTENCE_WINDOW, search_chunks


def retrieve_sentence_window_chunks(
    query: str,
    k: int = 5,
    arxiv_id: str | None = None,
) -> list[RetrievedChunk]:
    normalized_query = query.strip()
    if not normalized_query:
        return []

    query_vectors = get_embedder().embed([normalized_query])
    if not query_vectors:
        raise ValueError("Embedding provider returned no vector for the query.")
    query_vector = query_vectors[0]
    if not query_vector:
        raise ValueError("Embedding provider returned an empty query vector.")

    overfetch = max(k * 3, k)
    hits = search_chunks(
        query_vector=query_vector,
        limit=overfetch,
        arxiv_id=arxiv_id,
        collection_name=COLLECTION_SENTENCE_WINDOW,
    )

    deduped: list[RetrievedChunk] = []
    seen_windows: set[str] = set()
    for hit in hits:
        chunk = _to_retrieved_chunk(hit.id, hit.score, hit.payload)
        window_key = f"{chunk.arxiv_id}::{chunk.section}::{chunk.text[:200]}"
        if window_key in seen_windows:
            continue
        seen_windows.add(window_key)
        deduped.append(chunk)
        if len(deduped) >= k:
            break
    return deduped


def _to_retrieved_chunk(point_id: Any, score: float, payload: dict[str, Any] | None) -> RetrievedChunk:
    raw_payload = payload or {}
    window_text = str(raw_payload.get("window_text") or raw_payload.get("text") or "")
    return RetrievedChunk(
        chunk_id=str(point_id),
        score=float(score),
        text=window_text,
        title=str(raw_payload.get("title", "")),
        arxiv_id=str(raw_payload.get("arxiv_id", "")),
        section=str(raw_payload.get("section", "")),
        chunk_index=int(raw_payload.get("sentence_index", -1)),
        sentence_text=str(raw_payload.get("sentence_text", "")),
    )
