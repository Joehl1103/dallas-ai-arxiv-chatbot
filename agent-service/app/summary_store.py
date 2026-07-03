from __future__ import annotations

"""
Durable key-value store for computed paper summaries (SQLite).

Why this exists:
    Computing a summary needs ~5 LLM calls (slow). A paper does not change, so we
    compute it once and persist the result here. Every later request - for any user -
    reads it back instantly instead of re-running the LLM.

This is the "source of truth" store, and it is deliberately separate from Qdrant:
    - Qdrant (vector DB) stores chunk vectors and answers similarity search.
    - This SQLite store keeps finished summary results, looked up by an exact key.

Key format:
    f"{arxiv_id}::{model}::{prompt_version}"
    Including model + prompt_version means that changing the model or the summary
    prompt automatically misses old entries (no stale results served).

Example:
    save_summary("2004.04906", "qwen2.5:7b", "v1", {"title": "DPR", "fields": {...}})
    data = get_summary("2004.04906", "qwen2.5:7b", "v1")   # -> dict, or None if absent
"""

import json
import sqlite3
from datetime import datetime, timezone

SUMMARY_DB_PATH = "./summary_store.db"


def _connect() -> sqlite3.Connection:
    """Open a connection and make sure the table exists (cheap, idempotent)."""
    conn = sqlite3.connect(SUMMARY_DB_PATH)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS summaries (
            key TEXT PRIMARY KEY,
            arxiv_id TEXT NOT NULL,
            model TEXT NOT NULL,
            prompt_version TEXT NOT NULL,
            payload TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    return conn


def _make_key(arxiv_id: str, model: str, prompt_version: str) -> str:
    return f"{arxiv_id}::{model}::{prompt_version}"


def get_summary(arxiv_id: str, model: str, prompt_version: str) -> dict | None:
    """
    Return the stored summary payload for this exact key, or None if not stored.

    Example:
        data = get_summary("2004.04906", "qwen2.5:7b", "v1")
    """
    key = _make_key(arxiv_id, model, prompt_version)
    conn = _connect()
    try:
        row = conn.execute(
            "SELECT payload FROM summaries WHERE key = ?", (key,)
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return None
    return json.loads(row[0])


def save_summary(arxiv_id: str, model: str, prompt_version: str, payload: dict) -> None:
    """
    Insert or replace the stored summary payload for this key.

    INSERT OR REPLACE means re-saving the same key overwrites cleanly (idempotent).
    """
    key = _make_key(arxiv_id, model, prompt_version)
    conn = _connect()
    try:
        conn.execute(
            """
            INSERT OR REPLACE INTO summaries
                (key, arxiv_id, model, prompt_version, payload, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                key,
                arxiv_id,
                model,
                prompt_version,
                json.dumps(payload),
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def list_summaries(model: str, prompt_version: str) -> list[dict]:
    """
    Return all stored summary payloads for a given model + prompt_version.

    Used by corpus analytics to compare fields (datasets, baselines) across papers.

    Example:
        rows = list_summaries("qwen2.5:7b", "v2")  # -> [ {arxiv_id, title, fields, ...}, ... ]
    """
    conn = _connect()
    try:
        rows = conn.execute(
            "SELECT payload FROM summaries WHERE model = ? AND prompt_version = ?",
            (model, prompt_version),
        ).fetchall()
    finally:
        conn.close()
    return [json.loads(row[0]) for row in rows]


def delete_summaries_for_paper(arxiv_id: str) -> int:
    """
    Delete all stored summaries for one paper. Returns rows deleted.

    Used to invalidate the store when a paper is re-ingested (force=true), so we
    never serve a summary built from stale chunks.
    """
    conn = _connect()
    try:
        cursor = conn.execute("DELETE FROM summaries WHERE arxiv_id = ?", (arxiv_id,))
        conn.commit()
        return cursor.rowcount
    finally:
        conn.close()
