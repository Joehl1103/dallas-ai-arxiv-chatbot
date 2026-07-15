"""Return AskResult via the Deep Agent graph (POST /ask adapter)."""

from __future__ import annotations

import queue
import threading
from collections.abc import Iterator
from typing import Any

from langchain_core.messages import AIMessage, ToolMessage

from agentic_rag.stream_bridge import set_stream_emitter, set_user_query
from app.agents.gate import Intent, classify_intent
from app.agents.qa import AskResult

_GREETING_ANSWER = (
    "Hello! I'm your research paper assistant. "
    "I can answer questions about the papers in your library, "
    "with citations to the exact sections. "
)

# Public alias for HTTP streaming / other callers that need the same greeting text.
GREETING_ANSWER = _GREETING_ANSWER


class AgentSkippedRagError(RuntimeError):
    """Raised when the Deep Agent graph finishes without producing a valid
    `answer_corpus_question` tool result for a non-greeting query.

    This is a fail-loud signal, not a recoverable condition: the caller
    (POST /ask in app/main.py) is expected to turn this into an HTTP 502
    rather than silently falling back to the linear RAG pipeline. Silently
    falling back would hide real agent bugs (e.g. the model deciding to
    "answer from memory" instead of citing the corpus).
    """


def ask_via_graph(
    query: str,
    *,
    k: int = 5,
    arxiv_id: str | None = None,
) -> AskResult:
    """
    Agentic /ask path: Gate 1 -> graph.invoke -> parse tool output -> AskResult.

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

    set_user_query(query)
    try:
        state = graph.invoke({"messages": [{"role": "user", "content": query}]})
    finally:
        set_user_query(None)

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


def iter_ask_via_graph_events(
    query: str,
    *,
    k: int = 5,
    arxiv_id: str | None = None,
) -> Iterator[dict[str, Any]]:
    """
    SSE-ready events for the agentic streaming path (Issue #22 Option A).

    Flow:
        greeting → status+done
        else → status(deciding) → (tool may emit retrieving/generating/token*)
             → done | raises AgentSkippedRagError

    Deep Agent `graph.invoke` runs in a worker thread so this generator can
    yield tool tokens as they arrive instead of buffering the whole graph run.
    """
    if classify_intent(query) is Intent.GREETING:
        yield {"type": "status", "phase": "greeting"}
        yield {"type": "done", "answer": _GREETING_ANSWER, "sources": []}
        return

    yield {"type": "status", "phase": "deciding"}

    event_q: queue.Queue[tuple[str, Any]] = queue.Queue()
    result_box: dict[str, AskResult] = {}
    error_box: dict[str, BaseException] = {}

    def emit(event: dict[str, Any]) -> None:
        event_q.put(("event", event))

    def worker() -> None:
        set_stream_emitter(emit)
        try:
            result_box["result"] = ask_via_graph(query, k=k, arxiv_id=arxiv_id)
        except BaseException as exc:  # noqa: BLE001 — surface to generator
            error_box["exc"] = exc
        finally:
            set_stream_emitter(None)
            event_q.put(("end", None))

    thread = threading.Thread(target=worker, name="ask-via-graph-stream", daemon=True)
    thread.start()

    while True:
        kind, payload = event_q.get()
        if kind == "end":
            break
        yield payload  # type: ignore[misc]

    thread.join()

    if "exc" in error_box:
        raise error_box["exc"]

    result = result_box["result"]
    yield {
        "type": "done",
        "answer": result.answer,
        "sources": [source.model_dump() for source in result.sources],
    }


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
