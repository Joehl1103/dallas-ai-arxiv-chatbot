"""POST /ask/unary routes through the Deep Agent graph (ask_via_graph).

Production chat uses POST /ask (SSE). These tests cover the unary backup.
"""
from __future__ import annotations

from app import main
from app.agents.qa import AskResult
from agentic_rag.invoke import AgentSkippedRagError


def test_ask_unary_returns_graph_result_on_success(client, monkeypatch):
    """A normal question is answered via ask_via_graph, not the linear pipeline."""
    expected = AskResult(
        answer="DPR is trained with a contrastive dual-encoder loss [1].",
        sources=[],
    )
    calls: list[dict] = []

    def fake_ask_via_graph(query, *, k, arxiv_id):
        calls.append({"query": query, "k": k, "arxiv_id": arxiv_id})
        return expected

    monkeypatch.setattr(main, "ask_via_graph", fake_ask_via_graph)

    response = client.post(
        "/ask/unary",
        json={"query": "How is DPR trained?", "k": 3, "arxiv_id": "2004.04906"},
    )

    assert response.status_code == 200
    assert response.json()["answer"] == expected.answer
    assert calls == [{"query": "How is DPR trained?", "k": 3, "arxiv_id": "2004.04906"}]


def test_ask_unary_returns_greeting_from_graph(client, monkeypatch):
    """The greeting response still comes back as a normal 200, sourced from
    ask_via_graph (which owns Gate 1 internally)."""
    greeting = AskResult(answer="Hello! I'm your research paper assistant. ", sources=[])
    monkeypatch.setattr(main, "ask_via_graph", lambda query, *, k, arxiv_id: greeting)

    response = client.post("/ask/unary", json={"query": "hi"})

    assert response.status_code == 200
    body = response.json()
    assert body["sources"] == []
    assert "research paper assistant" in body["answer"]


def test_ask_unary_returns_502_when_agent_skips_rag_tool(client, monkeypatch):
    """AgentSkippedRagError must surface as a 502 with a clear detail message
    — the fail-loud contract for this route. No fallback to answer_question."""

    def raise_skip(query, *, k, arxiv_id):
        raise AgentSkippedRagError("graph did not call answer_corpus_question")

    monkeypatch.setattr(main, "ask_via_graph", raise_skip)

    response = client.post("/ask/unary", json={"query": "How is DPR trained?"})

    assert response.status_code == 502
    detail = response.json()["detail"]
    assert "agent" in detail.lower() or "rag" in detail.lower()
