"""Unit tests for the disconnect-cancellation path in `ask_via_graph` (#50).

`ask_via_graph` is now `async` and races the graph run (as an `asyncio.Task`)
against polling `http_request.is_disconnected()`. These tests are hermetic —
same trick as `test_invoke_agentic.py`: a fake `agentic_rag.agent` module is
installed under `sys.modules` so the lazy `from agentic_rag.agent import
graph` import inside `ask_via_graph` never touches the real `deepagents`
graph.

No pytest-asyncio plugin is installed in this project, so async test bodies
are run via `asyncio.run(...)` inside plain sync `test_*` functions — no new
dev dependency needed for two tests.

Contract under test:
  - If the graph finishes before any disconnect is observed, the normal
    AskResult is returned (existing behavior, unaffected by the polling loop).
  - If `http_request.is_disconnected()` ever returns True while the graph
    task is still running, the task is cancelled and `AskCancelledError` is
    raised — the graph task must actually be cancelled (not just abandoned).
"""
from __future__ import annotations

import asyncio
import sys
import types
from typing import Any

import pytest
from langchain_core.messages import AIMessage, ToolMessage

from app.agents.qa import AskResult


class _FakeAsyncGraph:
    """Stand-in for the compiled Deep Agent graph's async interface.

    `ainvoke()` awaits `delay_seconds` (simulating an in-flight LLM/tool
    call) before returning the configured `messages`, wrapped in the same
    `{"messages": [...]}` state shape the real LangGraph graph returns. If
    cancelled mid-await, the `except asyncio.CancelledError` branch records
    that fact so tests can assert real cancellation happened (not just that
    the caller stopped awaiting).
    """

    def __init__(self, messages: list[Any], *, delay_seconds: float = 0.0) -> None:
        self.messages = messages
        self.delay_seconds = delay_seconds
        self.was_cancelled = False

    async def ainvoke(self, state: dict) -> dict:
        try:
            if self.delay_seconds:
                await asyncio.sleep(self.delay_seconds)
            return {"messages": self.messages}
        except asyncio.CancelledError:
            self.was_cancelled = True
            raise


class _FakeDisconnectRequest:
    """Stand-in for FastAPI's `Request`, exposing only `is_disconnected()`.

    `disconnect_after_calls` lets a test say "report connected for the first
    N polls, then disconnected" so we can simulate a disconnect that arrives
    partway through a graph run.
    """

    def __init__(self, disconnect_after_calls: int | None) -> None:
        self.disconnect_after_calls = disconnect_after_calls
        self.calls = 0

    async def is_disconnected(self) -> bool:
        self.calls += 1
        if self.disconnect_after_calls is None:
            return False
        return self.calls > self.disconnect_after_calls


def _install_fake_agent_module(monkeypatch: pytest.MonkeyPatch, graph: _FakeAsyncGraph) -> None:
    fake_module = types.ModuleType("agentic_rag.agent")
    fake_module.graph = graph
    monkeypatch.setitem(sys.modules, "agentic_rag.agent", fake_module)


def _tool_message(ask_result: AskResult, *, name: str = "answer_corpus_question") -> ToolMessage:
    return ToolMessage(content=ask_result.model_dump_json(), name=name, tool_call_id="call-1")


# --- Happy path: no disconnect, graph finishes normally -----------------------


def test_returns_ask_result_when_client_stays_connected(monkeypatch: pytest.MonkeyPatch) -> None:
    """With no disconnect ever observed, ask_via_graph behaves exactly like
    the pre-#50 synchronous version — it awaits the graph and returns its
    AskResult."""
    from agentic_rag.invoke import ask_via_graph

    expected = AskResult(answer="DPR uses a dual-encoder [1].", sources=[])
    messages = [AIMessage(content=""), _tool_message(expected)]
    fake_graph = _FakeAsyncGraph(messages, delay_seconds=0.05)
    _install_fake_agent_module(monkeypatch, fake_graph)
    fake_request = _FakeDisconnectRequest(disconnect_after_calls=None)

    result = asyncio.run(ask_via_graph("How is DPR trained?", http_request=fake_request))

    assert result == expected
    assert not fake_graph.was_cancelled


# --- Cancellation: disconnect observed mid-run --------------------------------


def test_cancels_graph_task_and_raises_on_disconnect(monkeypatch: pytest.MonkeyPatch) -> None:
    """Once is_disconnected() reports True, the in-flight graph task must be
    cancelled (not merely ignored) and AskCancelledError raised."""
    from agentic_rag.invoke import AskCancelledError, ask_via_graph

    # Graph "runs" far longer than the polling loop's disconnect check, so
    # the disconnect is guaranteed to land before the graph would finish.
    fake_graph = _FakeAsyncGraph([AIMessage(content="too slow")], delay_seconds=5.0)
    _install_fake_agent_module(monkeypatch, fake_graph)
    # Report "connected" on the first poll, "disconnected" from then on —
    # simulates a disconnect arriving shortly after the request started.
    fake_request = _FakeDisconnectRequest(disconnect_after_calls=1)

    with pytest.raises(AskCancelledError):
        asyncio.run(ask_via_graph("How is DPR trained?", http_request=fake_request))

    assert fake_graph.was_cancelled


def test_greeting_short_circuits_before_touching_http_request(monkeypatch: pytest.MonkeyPatch) -> None:
    """Gate 1 still returns instantly and never polls the request — nothing
    to cancel for a canned greeting reply."""
    from agentic_rag.invoke import ask_via_graph

    fake_request = _FakeDisconnectRequest(disconnect_after_calls=None)

    result = asyncio.run(ask_via_graph("hello", http_request=fake_request))

    assert result.sources == []
    assert "research paper assistant" in result.answer
    assert fake_request.calls == 0
