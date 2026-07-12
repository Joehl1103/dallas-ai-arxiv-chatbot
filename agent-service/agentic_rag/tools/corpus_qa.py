"""LangChain tool wrapping the existing RAG pipeline (no rewrite of qa.py)."""

from __future__ import annotations

from langchain_core.tools import tool

from app.agents.qa import AskResult, answer_question


def run_corpus_qa(query: str, k: int = 5, arxiv_id: str | None = None) -> AskResult:
    """Shared impl used by the @tool and by invoke fallback tests."""
    return answer_question(query=query, k=k, arxiv_id=arxiv_id)


@tool
def answer_corpus_question(query: str, k: int = 5, arxiv_id: str | None = None) -> str:
    """Answer a question grounded in the indexed arXiv paper corpus with citations."""
    return run_corpus_qa(query=query, k=k, arxiv_id=arxiv_id).model_dump_json()
