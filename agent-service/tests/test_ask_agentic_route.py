"""POST /ask now routes through the Deep Agent graph (ask_via_graph) instead
of the linear pipeline (answer_question).

These tests patch `app.main.ask_via_graph` directly (same pattern as the
other route tests in this suite, e.g. test_corpus_analytics.py) so they
never touch the real Deep Agent graph or its `deepagents` dependency. The
route is `async def` (#50 — needed so a client disconnect can interrupt the
graph run), so the fakes here are async functions and FastAPI's TestClient
drives them the same way it drives the real route.

Contract under test:
  - A normal question calls ask_via_graph and returns its AskResult as the
    HTTP 200 response body.
  - A greeting still returns the canned greeting (ask_via_graph handles
    Gate 1 internally, so main.py doesn't need its own greeting branch
    anymore for this path — verified via the same ask_via_graph mock).
  - If ask_via_graph raises AgentSkippedRagError, POST /ask responds with
    HTTP 502 and a clear detail message (no silent fallback to
    answer_question).
  - If ask_via_graph raises AskCancelledError (client disconnected), POST
    /ask responds with HTTP 499 — distinct from the 502 above.
"""
from __future__ import annotations

from app import main
from app.agents.qa import AskResult
from agentic_rag.invoke import AgentSkippedRagError, AskCancelledError


def test_ask_returns_graph_result_on_success(client, monkeypatch):
    """A normal question is answered via ask_via_graph, not the linear pipeline."""
    expected = AskResult(
        answer="DPR is trained with a contrastive dual-encoder loss [1].",
        sources=[],
    )
    calls: list[dict] = []

    async def fake_ask_via_graph(query, *, k, arxiv_id, http_request):
        calls.append({"query": query, "k": k, "arxiv_id": arxiv_id})
        return expected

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

    async def fake_ask_via_graph(query, *, k, arxiv_id, http_request):
        return greeting

    monkeypatch.setattr(main, "ask_via_graph", fake_ask_via_graph)

    response = client.post("/ask", json={"query": "hi"})

    assert response.status_code == 200
    body = response.json()
    assert body["sources"] == []
    assert "research paper assistant" in body["answer"]


def test_ask_returns_502_when_agent_skips_rag_tool(client, monkeypatch):
    """AgentSkippedRagError must surface as a 502 with a clear detail message
    — the fail-loud contract for this route. No fallback to answer_question."""

    async def raise_skip(query, *, k, arxiv_id, http_request):
        raise AgentSkippedRagError("graph did not call answer_corpus_question")

    monkeypatch.setattr(main, "ask_via_graph", raise_skip)

    response = client.post("/ask", json={"query": "How is DPR trained?"})

    assert response.status_code == 502
    detail = response.json()["detail"]
    assert "agent" in detail.lower() or "rag" in detail.lower()


def test_ask_returns_499_when_client_disconnects(client, monkeypatch):
    """AskCancelledError (client disconnected mid-run) must surface as HTTP
    499 — distinct from the 502 used for a genuine agent failure."""

    async def raise_cancelled(query, *, k, arxiv_id, http_request):
        raise AskCancelledError("client disconnected before the agent finished answering")

    monkeypatch.setattr(main, "ask_via_graph", raise_cancelled)

    response = client.post("/ask", json={"query": "How is DPR trained?"})

    assert response.status_code == 499
    assert "disconnected" in response.json()["detail"].lower()
