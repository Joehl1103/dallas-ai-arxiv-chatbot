from __future__ import annotations

"""
Question-answer synthesis over retrieved context chunks.

Input:
    query + retrieval options
Output:
    AskResult(answer, sources) where sources are the retrieved citations.

This module enforces grounded prompting by instructing the LLM to answer from
provided context only and cite context blocks with [n] notation.
"""

from pydantic import BaseModel

from app.agents.retriever import RetrievedChunk, retrieve_chunks
from app.agents.retriever_sentence_window import retrieve_sentence_window_chunks
from app.providers.factory import get_llm


class SourceCitation(BaseModel):
    n: int
    chunk_id: str
    score: float
    title: str
    arxiv_id: str
    section: str
    chunk_index: int
    text: str


class AskResult(BaseModel):
    answer: str
    sources: list[SourceCitation]


def answer_question(query: str, k: int = 5, arxiv_id: str | None = None) -> AskResult:
    """
    Ask flow over the `papers` collection.

    Example:
        result = answer_question(
            query="What problem does DPR solve?",
            k=5,
            arxiv_id="2004.04906",
        )
    """
    chunks = retrieve_chunks(query=query, k=k, arxiv_id=arxiv_id)
    if not chunks:
        return AskResult(
            answer="I could not find relevant context in the indexed papers.",
            sources=[],
        )

    prompt = _build_grounded_prompt(query=query, chunks=chunks)
    answer = get_llm().generate(prompt)
    if not answer:
        answer = "I could not generate an answer from the retrieved context."
    return AskResult(answer=answer, sources=_build_sources(chunks))


def answer_question_sentence_window(
    query: str,
    k: int = 5,
    arxiv_id: str | None = None,
) -> AskResult:
    """Ask flow over the sentence-window collection (Method B)."""
    chunks = retrieve_sentence_window_chunks(query=query, k=k, arxiv_id=arxiv_id)
    if not chunks:
        return AskResult(
            answer="I could not find relevant context in the indexed papers.",
            sources=[],
        )

    prompt = _build_grounded_prompt(query=query, chunks=chunks)
    answer = get_llm().generate(prompt)
    if not answer:
        answer = "I could not generate an answer from the retrieved context."
    return AskResult(answer=answer, sources=_build_sources(chunks))


def _build_grounded_prompt(query: str, chunks: list[RetrievedChunk]) -> str:
    """Build prompt with numbered context blocks for explicit citation mapping."""
    context_blocks = []
    for idx, chunk in enumerate(chunks, start=1):
        context_blocks.append(
            f"[{idx}] title={chunk.title}; arxiv_id={chunk.arxiv_id}; "
            f"section={chunk.section}; chunk_index={chunk.chunk_index}\n{chunk.text}"
        )

    context = "\n\n".join(context_blocks)
    return (
        "You are answering questions about research papers.\n"
        "Use only the context below. If context is insufficient, say so explicitly.\n"
        "Cite every key claim with bracket citations like [1], [2].\n"
        "Do not fabricate details beyond provided context.\n\n"
        f"Question:\n{query}\n\n"
        f"Context:\n{context}\n\n"
        "Answer:"
    )


def _build_sources(chunks: list[RetrievedChunk]) -> list[SourceCitation]:
    """Convert retrieved chunks into API response citation objects."""
    sources: list[SourceCitation] = []
    for idx, chunk in enumerate(chunks, start=1):
        sources.append(
            SourceCitation(
                n=idx,
                chunk_id=chunk.chunk_id,
                score=chunk.score,
                title=chunk.title,
                arxiv_id=chunk.arxiv_id,
                section=chunk.section,
                chunk_index=chunk.chunk_index,
                text=chunk.text,
            )
        )
    return sources
