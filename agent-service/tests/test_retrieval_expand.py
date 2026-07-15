"""Hermetic tests for retrieval query expansion (no Qdrant/Ollama)."""

from __future__ import annotations

from app.agents.retriever import expand_retrieval_query


def test_expand_training_how_question() -> None:
    expanded = expand_retrieval_query("How is DPR trained?")
    assert expanded is not None
    assert "How is DPR trained?" in expanded
    assert "training method" in expanded
    assert "in-batch" in expanded
    assert "method architecture" in expanded


def test_expand_compare_question() -> None:
    expanded = expand_retrieval_query(
        "How do DPR and RAG differ on problem, retrieval, and results?"
    )
    assert expanded is not None
    assert "problem statement" in expanded
    assert "open-domain" in expanded


def test_expand_skips_non_training_question() -> None:
    assert expand_retrieval_query("What datasets does the paper evaluate on?") is None


def test_expand_empty() -> None:
    assert expand_retrieval_query("   ") is None
