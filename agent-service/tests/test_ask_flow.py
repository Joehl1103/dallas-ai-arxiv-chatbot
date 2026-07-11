"""End-to-end `/ask` behavior for the two user-facing flows:

1. A generic/greeting message returns a generic response with **no** sources
   (short-circuits before retrieval and the LLM).
2. A paper question returns an answer **with sources** (retrieval + grounded
   generation), and low-confidence retrieval is refused rather than answered.

The retriever and LLM are faked (see conftest.py) so these run without Ollama
or Qdrant.
"""
from __future__ import annotations

import pytest

from app.agents import qa
from app.providers.errors import ProviderUnavailableError
from app.settings import get_settings
from tests.conftest import FakeLLM, make_chunk


# --- Flow 1: generic message -> generic response, no sources -----------------


@pytest.mark.parametrize("greeting", ["hi", "hello", "thanks!", "hey there"])
def test_greeting_returns_generic_response_without_sources(client, greeting):
    response = client.post("/ask", json={"query": greeting})

    assert response.status_code == 200
    body = response.json()
    assert "research paper assistant" in body["answer"].lower()
    assert body["sources"] == []


def test_greeting_does_not_call_retriever_or_llm(client, monkeypatch):
    """The greeting path must never touch retrieval or the LLM."""

    def _boom(*args, **kwargs):  # pragma: no cover - fails the test if reached
        raise AssertionError("greeting path should not retrieve or call the LLM")

    monkeypatch.setattr(qa, "retrieve_chunks", _boom)
    monkeypatch.setattr(qa, "get_llm", _boom)

    response = client.post("/ask", json={"query": "hello"})

    assert response.status_code == 200
    assert response.json()["sources"] == []


# --- Flow 2: paper question -> answer with sources ---------------------------


def test_paper_question_returns_answer_with_sources(client, monkeypatch):
    fake_llm = FakeLLM("DPR is trained with a contrastive dual-encoder loss [1].")
    # A confident retrieval hit (score above the gray-zone upper bound).
    monkeypatch.setattr(qa, "retrieve_chunks", lambda **kwargs: [make_chunk(0.82)])
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)

    response = client.post("/ask", json={"query": "How is DPR trained?"})

    assert response.status_code == 200
    body = response.json()
    assert body["answer"] == "DPR is trained with a contrastive dual-encoder loss [1]."

    assert len(body["sources"]) == 1
    source = body["sources"][0]
    # The citation shape the frontend/backend contract depends on.
    assert source["n"] == 1
    assert source["title"] == "Dense Passage Retrieval for Open-Domain Question Answering"
    assert source["arxiv_id"] == "2004.04906"
    assert source["section"] == "Method"
    assert source["text"]
    assert source["chunk_id"] == "chunk-1"

    # The LLM was actually invoked with a grounded prompt containing the context.
    assert fake_llm.prompts, "expected the LLM to be called for a real question"
    assert "[1]" in fake_llm.prompts[0]


def test_low_score_question_is_refused_without_sources(client, monkeypatch):
    """Gate 2: below min_retrieval_score -> out-of-corpus refusal, no LLM call."""
    fake_llm = FakeLLM()
    settings = get_settings()
    monkeypatch.setattr(
        qa, "retrieve_chunks", lambda **kwargs: [make_chunk(settings.min_retrieval_score - 0.1)]
    )
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)

    response = client.post("/ask", json={"query": "What is the best pizza topping?"})

    assert response.status_code == 200
    body = response.json()
    assert body["sources"] == []
    assert "doesn't seem to be covered" in body["answer"]
    assert fake_llm.prompts == [], "refused questions must not call the LLM"


def test_gray_zone_question_is_refused_without_sources(client, monkeypatch):
    """Gate 2: score in [min, gray_upper) -> weak-match refusal, no LLM call."""
    fake_llm = FakeLLM()
    settings = get_settings()
    gray_score = (settings.min_retrieval_score + settings.gray_zone_upper) / 2
    monkeypatch.setattr(qa, "retrieve_chunks", lambda **kwargs: [make_chunk(gray_score)])
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)

    response = client.post("/ask", json={"query": "How do transformers work?"})

    assert response.status_code == 200
    body = response.json()
    assert body["sources"] == []
    assert "weak match" in body["answer"]
    assert fake_llm.prompts == []


def test_empty_retrieval_returns_no_context_message(client, monkeypatch):
    monkeypatch.setattr(qa, "retrieve_chunks", lambda **kwargs: [])
    monkeypatch.setattr(qa, "get_llm", lambda: FakeLLM())

    response = client.post("/ask", json={"query": "Something not in the corpus at all?"})

    assert response.status_code == 200
    body = response.json()
    assert body["sources"] == []
    assert "could not find relevant context" in body["answer"]


def test_ask_rejects_empty_query(client):
    """The request contract requires a non-empty query."""
    response = client.post("/ask", json={"query": ""})
    assert response.status_code == 422


def test_ollama_down_returns_503_with_actionable_message(client, monkeypatch):
    """When the LLM/embedding provider is unreachable, /ask must return a clear
    503 (not an opaque 500) so the message survives to the UI."""

    def _unavailable(**kwargs):
        raise ProviderUnavailableError(
            "Cannot reach the Ollama service. Make sure Ollama is running "
            "(`ollama serve`) with the required models pulled."
        )

    monkeypatch.setattr(qa, "retrieve_chunks", _unavailable)

    response = client.post("/ask", json={"query": "How is DPR trained?"})

    assert response.status_code == 503
    assert "Ollama" in response.json()["detail"]
