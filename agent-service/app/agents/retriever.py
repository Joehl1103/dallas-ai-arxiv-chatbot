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


def expand_retrieval_query(query: str) -> str | None:
    """
    Build a second, method-oriented retrieval string when helpful.

    Embedding search is query-sensitive. This expansion is corpus-agnostic
    (no paper ID list). Returns None when no expansion is warranted.
    """
    normalized = query.strip()
    if not normalized:
        return None

    lower = normalized.lower()
    extras: list[str] = []
    if any(token in lower for token in ("train", "trained", "training", "learn", "learned", "learning")):
        extras.append("training method objective loss positive negative passages in-batch")
    if any(token in lower for token in ("how is", "how does", "how do", "how are", "how can")):
        extras.append("method architecture")
    if any(
        token in lower
        for token in ("differ", "compare", "difference", "versus", " vs ", "contrast")
    ):
        extras.append("problem statement retrieval method results evaluation open-domain")

    if not extras:
        return None

    expanded = f"{normalized} {' '.join(extras)}"
    return expanded if expanded != normalized else None


def retrieve_chunks(
    query: str,
    k: int = 5,
    arxiv_id: str | None = None,
    *,
    extra_queries: list[str] | None = None,
) -> list[RetrievedChunk]:
    """
    Retrieve top-k chunks for a query from the `papers` collection.

    Runs the primary query, optional method-oriented expansions, and any
    extra_queries (e.g. an agent rewrite), then merges by chunk_id keeping
    the best score.
    """
    normalized_query = query.strip()
    if not normalized_query and not extra_queries:
        return []

    queries: list[str] = []
    for candidate in [normalized_query, *(extra_queries or [])]:
        text = (candidate or "").strip()
        if not text or text in queries:
            continue
        queries.append(text)
        expanded = expand_retrieval_query(text)
        if expanded is not None and expanded not in queries:
            queries.append(expanded)

    if not queries:
        return []

    best_by_id: dict[str, RetrievedChunk] = {}
    for retrieval_query in queries:
        for chunk in _retrieve_once(retrieval_query, k=k, arxiv_id=arxiv_id):
            previous = best_by_id.get(chunk.chunk_id)
            if previous is None or chunk.score > previous.score:
                best_by_id[chunk.chunk_id] = chunk

    ranked = sorted(best_by_id.values(), key=lambda item: item.score, reverse=True)
    return ranked[:k]


def _retrieve_once(
    query: str,
    *,
    k: int,
    arxiv_id: str | None,
) -> list[RetrievedChunk]:
    query_vectors = get_embedder().embed([query])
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
    return [_to_retrieved_chunk(hit.id, hit.score, hit.payload) for hit in hits]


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
