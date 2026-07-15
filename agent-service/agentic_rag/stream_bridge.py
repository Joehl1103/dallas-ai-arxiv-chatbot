"""Shared ask-run context: SSE sink + original user question.

While the agent graph runs, the corpus tool may emit status/token events and
should retrieve using the *user's* question (not only a model rewrite).
Process-wide slots (not ContextVar) so worker threads still see the values.
"""

from __future__ import annotations

import threading
from collections.abc import Callable
from typing import Any

_lock = threading.Lock()
_emitter: Callable[[dict[str, Any]], None] | None = None
_user_query: str | None = None


def set_stream_emitter(emitter: Callable[[dict[str, Any]], None] | None) -> None:
    """Install or clear the active SSE event sink for the current ask."""
    global _emitter
    with _lock:
        _emitter = emitter


def has_stream_emitter() -> bool:
    """True when POST /ask streaming (or a test) has installed an event sink."""
    with _lock:
        return _emitter is not None


def emit_stream_event(event: dict[str, Any]) -> None:
    """Forward one SSE-shaped event if a sink is installed; otherwise no-op."""
    with _lock:
        emitter = _emitter
    if emitter is not None:
        emitter(event)


def set_user_query(query: str | None) -> None:
    """Record the HTTP/user question for this ask (cleared when the ask ends)."""
    global _user_query
    with _lock:
        _user_query = query.strip() if query and query.strip() else None


def get_user_query() -> str | None:
    """Original user question for the in-flight ask, if set."""
    with _lock:
        return _user_query
