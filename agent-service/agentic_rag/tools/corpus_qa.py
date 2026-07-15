"""LangChain tool wrapping the existing RAG pipeline (no rewrite of qa.py)."""

from __future__ import annotations

from langchain_core.tools import tool

from agentic_rag.stream_bridge import (
    emit_stream_event,
    get_user_query,
    has_stream_emitter,
)
from app.agents.qa import AskResult, SourceCitation, answer_question, iter_answer_question_events


def run_corpus_qa(query: str, k: int = 5, arxiv_id: str | None = None) -> AskResult:
    """
    Shared impl used by the @tool and by invoke fallback tests.

    Retrieval always includes the HTTP user question when the agent graph set
    one, so a bad model rewrite cannot drop the user's compare/train wording.
    The tool `query` is kept as an extra retrieval string when it differs.
    """
    user_query = get_user_query()
    display_query = (user_query or query).strip() or query
    extra_queries: list[str] = []
    if user_query and query.strip() and query.strip() != user_query.strip():
        extra_queries.append(query.strip())

    if not has_stream_emitter():
        return answer_question(
            query=display_query,
            k=k,
            arxiv_id=arxiv_id,
            extra_queries=extra_queries or None,
        )

    answer = ""
    sources: list[SourceCitation] = []
    for event in iter_answer_question_events(
        query=display_query,
        k=k,
        arxiv_id=arxiv_id,
        extra_queries=extra_queries or None,
    ):
        if event["type"] == "done":
            answer = str(event.get("answer") or "")
            raw_sources = event.get("sources") or []
            sources = [SourceCitation.model_validate(item) for item in raw_sources]
            continue
        emit_stream_event(event)

    return AskResult(answer=answer, sources=sources)


@tool
def answer_corpus_question(query: str, k: int = 5, arxiv_id: str | None = None) -> str:
    """Answer a question grounded in the indexed arXiv paper corpus with citations.

    Args:
        query: Retrieval-oriented search text (include method keywords from the paper,
            not only casual user wording).
        k: Number of chunks to retrieve.
        arxiv_id: Optional paper filter (e.g. "2004.04906" for DPR).
    """
    return run_corpus_qa(query=query, k=k, arxiv_id=arxiv_id).model_dump_json()
