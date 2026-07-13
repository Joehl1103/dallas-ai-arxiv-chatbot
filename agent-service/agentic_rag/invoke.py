"""Return AskResult via the Deep Agent graph (POST /ask adapter)."""

from __future__ import annotations

import asyncio
from typing import Protocol

from langchain_core.messages import AIMessage, ToolMessage

from app.agents.gate import Intent, classify_intent
from app.agents.qa import AskResult

_GREETING_ANSWER = (
    "Hello! I'm your research paper assistant. "
    "I can answer questions about the papers in your library, "
    "with citations to the exact sections. "
)

# How often we poll for a client disconnect while the graph task is running.
# ~10x/sec is frequent enough that a stop feels immediate without burning
# CPU on a tight loop.
_DISCONNECT_POLL_INTERVAL_SECONDS = 0.1


class SupportsIsDisconnected(Protocol):
    """The one method `ask_via_graph` needs from FastAPI's `Request`. Typed
    as a narrow Protocol (instead of importing `fastapi.Request` here) so
    this module stays easy to test with a hand-rolled fake."""

    async def is_disconnected(self) -> bool: ...


class AgentSkippedRagError(RuntimeError):
    """Raised when the Deep Agent graph finishes without producing a valid
    `answer_corpus_question` tool result for a non-greeting query.

    This is a fail-loud signal, not a recoverable condition: the caller
    (POST /ask in app/main.py) is expected to turn this into an HTTP 502
    rather than silently falling back to the linear RAG pipeline. Silently
    falling back would hide real agent bugs (e.g. the model deciding to
    "answer from memory" instead of citing the corpus).
    """


class AskCancelledError(RuntimeError):
    """Raised when the client disconnected before the graph run finished.

    The caller (POST /ask in app/main.py) maps this to HTTP 499 (Client
    Closed Request) — distinct from AgentSkippedRagError's 502, so logs and
    metrics can tell "the user stopped waiting" apart from "the agent
    failed to answer".
    """


async def ask_via_graph(
    query: str,
    *,
    k: int = 5,
    arxiv_id: str | None = None,
    http_request: SupportsIsDisconnected,
) -> AskResult:
    """
    Agentic /ask path: Gate 1 -> graph.ainvoke (cancellable) -> parse tool
    output -> AskResult.

    The graph run is started as an asyncio.Task and raced against polling
    `http_request.is_disconnected()`. If the client disconnects (the
    frontend's stop button aborts its fetch, which the backend turns into
    closing its own connection to the agent), the graph task is cancelled
    and AskCancelledError is raised. LangGraph checkpoints between
    super-steps, so cancellation lands at the *next turn boundary* — an
    in-flight LLM/tool call finishes first (cooperative, not a hard kill).

    Raises AgentSkippedRagError if the graph does not call
    answer_corpus_question (or its output can't be parsed) for a
    non-greeting query. There is no fallback to the linear pipeline here —
    see AgentSkippedRagError's docstring for why.

    Note: `k` and `arxiv_id` are currently unused by the graph itself (the
    Deep Agent tool call decides its own retrieval parameters), but are kept
    on the signature to match the /ask request contract and for future use
    if the graph is taught to respect caller-supplied retrieval settings.
    """
    if classify_intent(query) is Intent.GREETING:
        return AskResult(answer=_GREETING_ANSWER, sources=[])

    from agentic_rag.agent import graph

    graph_task = asyncio.create_task(
        graph.ainvoke({"messages": [{"role": "user", "content": query}]})
    )

    while not graph_task.done():
        if await http_request.is_disconnected():
            graph_task.cancel()
            raise AskCancelledError(
                f"client disconnected before the agent finished answering: {query!r}"
            )
        await asyncio.sleep(_DISCONNECT_POLL_INTERVAL_SECONDS)

    state = await graph_task
    messages = state.get("messages", [])

    tool_result = _extract_tool_ask(messages)
    if tool_result is not None:
        return tool_result

    # The model answered without calling the RAG tool (or its tool output
    # was not a valid AskResult). Fail loudly instead of silently
    # falling back to the linear pipeline.
    raise AgentSkippedRagError(
        f"Deep Agent graph did not produce a valid answer_corpus_question "
        f"result for query: {query!r}"
    )


def _extract_tool_ask(messages: list) -> AskResult | None:
    """Parse structured AskResult JSON from answer_corpus_question ToolMessage."""
    for message in reversed(messages):
        if not isinstance(message, ToolMessage):
            continue
        if getattr(message, "name", None) != "answer_corpus_question":
            continue
        content = message.content
        if not isinstance(content, str) or not content.strip().startswith("{"):
            continue
        try:
            return AskResult.model_validate_json(content)
        except ValueError:
            continue
    return None


def last_assistant_text(messages: list) -> str | None:
    """Best-effort final assistant string (debug / scratch scripts)."""
    for message in reversed(messages):
        if isinstance(message, AIMessage) and message.content:
            text = message.content
            return text if isinstance(text, str) else str(text)
    return None
