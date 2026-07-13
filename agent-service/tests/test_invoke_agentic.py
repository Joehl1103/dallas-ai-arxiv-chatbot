"""Unit tests for `agentic_rag.invoke.ask_via_graph`.

These tests exercise the adapter that turns a Deep Agent graph run into an
`AskResult`. The suite is hermetic: `agentic_rag.agent` (and therefore the
real `deepagents` package) is never imported. Instead we install a fake
module under `sys.modules["agentic_rag.agent"]` with a `graph` attribute
before calling `ask_via_graph`, because `ask_via_graph` does a *lazy* import
(`from agentic_rag.agent import graph`) inside the function body. Patching
`sys.modules` ahead of the call satisfies that import without ever touching
the real `agent.py` (which pulls in `deepagents`, `langchain_ollama`, etc. —
none of which are installed in the hermetic test env).

`ask_via_graph` is async (#50 — it races the graph run against a client
disconnect poll), so these tests run their async bodies via
`asyncio.run(...)` inside plain sync `test_*` functions. See
`test_invoke_cancellation.py` for the disconnect/cancellation-specific
tests; this file focuses on the pre-existing tool-result contract.

Contract under test:
  - A greeting query short-circuits before the graph is ever invoked.
  - A non-greeting query where the graph produced a valid
    `answer_corpus_question` ToolMessage returns that AskResult.
  - A non-greeting query where the graph never called the tool (or the tool
    output can't be parsed) raises `AgentSkippedRagError` — there is no
    silent fallback to the linear pipeline anymore.
"""
from __future__ import annotations

import asyncio
import sys
import types
from typing import Any

import pytest
from langchain_core.messages import AIMessage, ToolMessage

from app.agents.qa import AskResult


class _FakeGraph:
    """Stand-in for the compiled Deep Agent graph.

    `ainvoke()` just returns whatever `messages` were configured on
    construction, wrapped in the same `{"messages": [...]}` state shape the
    real LangGraph graph returns.
    """

    def __init__(self, messages: list[Any]) -> None:
        self.messages = messages
        self.invoke_calls: list[dict] = []

    async def ainvoke(self, state: dict) -> dict:
        self.invoke_calls.append(state)
        return {"messages": self.messages}


class _FakeConnectedRequest:
    """Fake FastAPI Request that never reports a disconnect — these tests
    are about the tool-result contract, not cancellation."""

    async def is_disconnected(self) -> bool:
        return False


def _install_fake_agent_module(monkeypatch: pytest.MonkeyPatch, graph: _FakeGraph) -> None:
    """Register a fake `agentic_rag.agent` module so the lazy
    `from agentic_rag.agent import graph` import inside `ask_via_graph`
    resolves to our fake graph instead of importing the real module
    (which requires the `deepagents` package)."""
    fake_module = types.ModuleType("agentic_rag.agent")
    fake_module.graph = graph
    monkeypatch.setitem(sys.modules, "agentic_rag.agent", fake_module)


def _tool_message(ask_result: AskResult, *, name: str = "answer_corpus_question") -> ToolMessage:
    """Build a ToolMessage carrying a serialized AskResult, matching what
    `agentic_rag.tools.corpus_qa.answer_corpus_question` returns."""
    return ToolMessage(content=ask_result.model_dump_json(), name=name, tool_call_id="call-1")


# --- Greeting short-circuit ---------------------------------------------------


def test_greeting_query_never_invokes_the_graph(monkeypatch: pytest.MonkeyPatch) -> None:
    """Gate 1 catches greetings before any graph import/invoke happens."""
    from agentic_rag.invoke import ask_via_graph

    # No fake module installed at all — if the greeting gate didn't
    # short-circuit, the lazy import would blow up with ModuleNotFoundError
    # for the real agentic_rag.agent (which needs deepagents).
    result = asyncio.run(ask_via_graph("hello", http_request=_FakeConnectedRequest()))

    assert result.sources == []
    assert "research paper assistant" in result.answer


# --- Happy path: graph called the RAG tool ------------------------------------


def test_graph_tool_result_is_returned_as_ask_result(monkeypatch: pytest.MonkeyPatch) -> None:
    """When the graph's last relevant message is a valid tool AskResult,
    ask_via_graph returns it unchanged."""
    from agentic_rag.invoke import ask_via_graph

    expected = AskResult(
        answer="DPR uses a dual-encoder trained with contrastive loss [1].",
        sources=[],
    )
    messages = [
        AIMessage(content=""),
        _tool_message(expected),
    ]
    fake_graph = _FakeGraph(messages)
    _install_fake_agent_module(monkeypatch, fake_graph)

    result = asyncio.run(
        ask_via_graph(
            "How is DPR trained?", k=5, arxiv_id="2004.04906", http_request=_FakeConnectedRequest()
        )
    )

    assert result == expected
    assert fake_graph.invoke_calls, "expected the graph to be invoked for a non-greeting query"


# --- Fail-loud: tool never called / no valid AskResult ------------------------


def test_missing_tool_message_raises_agent_skipped_rag_error(monkeypatch: pytest.MonkeyPatch) -> None:
    """If the model answered directly without calling answer_corpus_question,
    ask_via_graph must raise instead of silently falling back to the linear
    pipeline."""
    from agentic_rag.invoke import ask_via_graph, AgentSkippedRagError

    messages = [AIMessage(content="DPR is a retrieval method.")]
    fake_graph = _FakeGraph(messages)
    _install_fake_agent_module(monkeypatch, fake_graph)

    with pytest.raises(AgentSkippedRagError):
        asyncio.run(ask_via_graph("How is DPR trained?", http_request=_FakeConnectedRequest()))


def test_unparseable_tool_message_raises_agent_skipped_rag_error(monkeypatch: pytest.MonkeyPatch) -> None:
    """A ToolMessage from the right tool but with non-JSON content (e.g. a
    stray error string) still counts as "no valid AskResult" and must raise."""
    from agentic_rag.invoke import ask_via_graph, AgentSkippedRagError

    messages = [
        ToolMessage(content="not json", name="answer_corpus_question", tool_call_id="call-1"),
    ]
    fake_graph = _FakeGraph(messages)
    _install_fake_agent_module(monkeypatch, fake_graph)

    with pytest.raises(AgentSkippedRagError):
        asyncio.run(ask_via_graph("How is DPR trained?", http_request=_FakeConnectedRequest()))


def test_empty_message_list_raises_agent_skipped_rag_error(monkeypatch: pytest.MonkeyPatch) -> None:
    """Defensive case: the graph returned no messages at all."""
    from agentic_rag.invoke import ask_via_graph, AgentSkippedRagError

    fake_graph = _FakeGraph([])
    _install_fake_agent_module(monkeypatch, fake_graph)

    with pytest.raises(AgentSkippedRagError):
        asyncio.run(ask_via_graph("How is DPR trained?", http_request=_FakeConnectedRequest()))
