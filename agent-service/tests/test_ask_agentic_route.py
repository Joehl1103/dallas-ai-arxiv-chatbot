"""POST /ask now routes through the Deep Agent graph (ask_via_graph) instead
of the linear pipeline (answer_question).

These tests patch `app.main.ask_via_graph` directly (same pattern as the
other route tests in this suite, e.g. test_corpus_analytics.py) so they
never touch the real Deep Agent graph or its `deepagents` dependency.

Contract under test:
  - A normal question calls ask_via_graph and returns its AskResult as the
    HTTP 200 response body.
  - A greeting still returns the canned greeting (ask_via_graph handles
    Gate 1 internally, so main.py doesn't need its own greeting branch
    anymore for this path — verified via the same ask_via_graph mock).
  - If ask_via_graph raises AgentSkippedRagError, POST /ask responds with
    HTTP 502 and a clear detail message (no silent fallback to
    answer_question).
  - If ask_via_graph raises EmptyCorpusError (issue #86 — no papers ever
    ingested), POST /ask responds with HTTP 409 and a distinct detail
    message. This is a separate signal from the 502 case above: 502 means
    "the agent misbehaved", 409 means "there's nothing to search yet".
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import main
from app.agents.qa import AskResult
from agentic_rag.invoke import AgentSkippedRagError
from app.vectorstore import EmptyCorpusError


def test_ask_returns_graph_result_on_success(client, monkeypatch):
    """A normal question is answered via ask_via_graph, not the linear pipeline."""
    expected = AskResult(
        answer="DPR is trained with a contrastive dual-encoder loss [1].",
        sources=[],
    )
    calls: list[dict] = []

    def fake_ask_via_graph(query, *, k, arxiv_id):
        calls.append({"query": query, "k": k, "arxiv_id": arxiv_id})
        return expected

    monkeypatch.setattr(main, "corpus_is_empty", lambda: False)
    monkeypatch.setattr(main, "ask_via_graph", fake_ask_via_graph)

    response = client.post(
        "/ask", json={"query": "How is DPR trained?", "k": 3, "arxiv_id": "2004.04906"}
    )

    assert response.status_code == 200
    assert response.json()["answer"] == expected.answer
    assert calls == [{"query": "How is DPR trained?", "k": 3, "arxiv_id": "2004.04906"}]


def test_ask_returns_greeting_from_graph(client, monkeypatch):
    """The greeting response still comes back as a normal 200, sourced from
    ask_via_graph (which owns Gate 1 internally)."""
    greeting = AskResult(answer="Hello! I'm your research paper assistant. ", sources=[])
    monkeypatch.setattr(main, "corpus_is_empty", lambda: False)
    monkeypatch.setattr(main, "ask_via_graph", lambda query, *, k, arxiv_id: greeting)

    response = client.post("/ask", json={"query": "hi"})

    assert response.status_code == 200
    body = response.json()
    assert body["sources"] == []
    assert "research paper assistant" in body["answer"]


def test_ask_returns_502_when_agent_skips_rag_tool(client, monkeypatch):
    """AgentSkippedRagError must surface as a 502 with a clear detail message
    — the fail-loud contract for this route. No fallback to answer_question."""

    def raise_skip(query, *, k, arxiv_id):
        raise AgentSkippedRagError("graph did not call answer_corpus_question")

    monkeypatch.setattr(main, "corpus_is_empty", lambda: False)
    monkeypatch.setattr(main, "ask_via_graph", raise_skip)

    response = client.post("/ask", json={"query": "How is DPR trained?"})

    assert response.status_code == 502
    detail = response.json()["detail"]
    assert "agent" in detail.lower() or "rag" in detail.lower()


def test_ask_returns_409_when_corpus_is_empty(client, monkeypatch):
    """EmptyCorpusError must surface as a 409 with a distinct detail message
    — separate from the 502 AgentSkippedRagError case above. A 409 means
    "ingest first", not "the agent misbehaved"."""

    def raise_empty_corpus(query, *, k, arxiv_id):
        raise EmptyCorpusError("Collection papers has no ingested papers.")

    monkeypatch.setattr(main, "corpus_is_empty", lambda: False)
    monkeypatch.setattr(main, "ask_via_graph", raise_empty_corpus)

    response = client.post("/ask", json={"query": "How is DPR trained?"})

    assert response.status_code == 409
    detail = response.json()["detail"]
    assert "ingest" in detail.lower()


class TestAskPreflightEmptyCorpusCheck:
    """POST /ask must catch an empty corpus BEFORE invoking the Deep Agent
    graph at all (issue #86 follow-up).

    Previously EmptyCorpusError only ever reached this route if the graph's
    LLM decided to call the RAG tool (which raises it deep inside
    search_chunks). If the LLM never called the tool — e.g. it tried to
    answer directly, or looped without tool use — the empty-corpus case
    fell through to the AgentSkippedRagError branch and returned a
    confusing 502 instead of the clear "ingest first" 409.

    The fix is a deterministic pre-flight check: `corpus_is_empty()` is
    called in the route itself, before ask_via_graph, so the 409 fires
    regardless of what the graph would have done.
    """

    def test_returns_409_without_calling_the_graph_when_corpus_is_empty(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """When corpus_is_empty() reports True, /ask must short-circuit to
        409 and never call ask_via_graph — proving the check runs first."""
        graph_calls: list[dict] = []

        def fake_ask_via_graph(query, *, k, arxiv_id):
            # If this runs, the pre-flight check failed to short-circuit.
            graph_calls.append({"query": query, "k": k, "arxiv_id": arxiv_id})
            raise AssertionError("ask_via_graph should not be called when corpus is empty")

        monkeypatch.setattr(main, "corpus_is_empty", lambda: True)
        monkeypatch.setattr(main, "ask_via_graph", fake_ask_via_graph)

        response = client.post("/ask", json={"query": "How is DPR trained?"})

        assert response.status_code == 409
        detail = response.json()["detail"]
        assert "ingest" in detail.lower()
        assert graph_calls == []

    def test_calls_the_graph_normally_when_corpus_is_not_empty(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Sanity check: the pre-flight check must not block the happy path."""
        expected = AskResult(answer="DPR uses a dual-encoder [1].", sources=[])

        monkeypatch.setattr(main, "corpus_is_empty", lambda: False)
        monkeypatch.setattr(main, "ask_via_graph", lambda query, *, k, arxiv_id: expected)

        response = client.post("/ask", json={"query": "How is DPR trained?"})

        assert response.status_code == 200
        assert response.json()["answer"] == expected.answer
