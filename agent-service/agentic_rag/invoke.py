"""Return AskResult via the Deep Agent graph (POST /ask adapter)."""

from __future__ import annotations

from langchain_core.messages import AIMessage, ToolMessage

from app.agents.gate import Intent, classify_intent
from app.agents.qa import AskResult, answer_question

_GREETING_ANSWER = (
    "Hello! I'm your research paper assistant. "
    "I can answer questions about the papers in your library, "
    "with citations to the exact sections. "
)


def ask_via_graph(
    query: str,
    *,
    k: int = 5,
    arxiv_id: str | None = None,
) -> AskResult:
    """
    Agentic /ask path: Gate 1 → graph.invoke → parse tool output → AskResult.

    Falls back to the linear pipeline if the model skips the RAG tool.
    """
    if classify_intent(query) is Intent.GREETING:
        return AskResult(answer=_GREETING_ANSWER, sources=[])

    from agentic_rag.agent import graph

    state = graph.invoke({"messages": [{"role": "user", "content": query}]})
    messages = state.get("messages", [])

    tool_result = _extract_tool_ask(messages)
    if tool_result is not None:
        return tool_result

    # Model answered without calling the tool — keep /ask reliable.
    return answer_question(query=query, k=k, arxiv_id=arxiv_id)


def _extract_tool_ask(messages: list) -> AskResult | None:
    """Parse structured AskResult JSON from answer_corpus_question ToolMessage."""
    for message in reversed(messages):
        if not isinstance(message, ToolMessage):
            continue
        if getattr(message, "name", None) not in (None, "answer_corpus_question"):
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
