"""Unit tests for `app.vectorstore.search_chunks` and `EmptyCorpusError`.

Contract under test (issue #86 — empty-corpus UX):
  - If the `papers` collection does not exist in Qdrant (nothing has ever
    been ingested), `search_chunks` must raise `EmptyCorpusError` instead of
    letting the underlying `client.query_points` call blow up with a raw
    `ValueError: Collection papers not found`.
  - If the collection exists but is empty (ingested once, then emptied, or
    a race before points land), `search_chunks` must NOT raise — an empty
    result list is a normal "no hits" outcome, not a corpus-missing error.

These tests never touch a real Qdrant instance: `app.vectorstore.get_qdrant_client`
is monkeypatched to return a small fake client exposing only the methods
`search_chunks` needs (`collection_exists`, `query_points`), matching the
hermetic style used elsewhere in this suite (see conftest.py).
"""
from __future__ import annotations

import pytest

from app import vectorstore
from app.vectorstore import EmptyCorpusError, search_chunks


class _FakeQdrantClient:
    """Stand-in for QdrantClient exposing only what search_chunks touches."""

    def __init__(self, *, collection_exists: bool, points: list | None = None) -> None:
        self._collection_exists = collection_exists
        self._points = points or []
        self.query_points_calls: list[dict] = []

    def collection_exists(self, collection_name: str) -> bool:
        return self._collection_exists

    def query_points(self, **kwargs):
        # Record the call so tests can assert we never reach Qdrant when the
        # collection is missing.
        self.query_points_calls.append(kwargs)
        return _FakeQueryResponse(self._points)


class _FakeQueryResponse:
    """Mirrors the shape of QdrantClient.query_points()'s return value."""

    def __init__(self, points: list) -> None:
        self.points = points


class TestSearchChunksMissingCollection:
    """The MISSING-collection case: nothing has ever been ingested."""

    def test_raises_empty_corpus_error_when_collection_missing(self, monkeypatch):
        fake_client = _FakeQdrantClient(collection_exists=False)
        monkeypatch.setattr(vectorstore, "get_qdrant_client", lambda: fake_client)

        with pytest.raises(EmptyCorpusError):
            search_chunks(query_vector=[0.1, 0.2, 0.3], limit=5)

    def test_does_not_call_query_points_when_collection_missing(self, monkeypatch):
        """Guard before the Qdrant call — no point sending a doomed request."""
        fake_client = _FakeQdrantClient(collection_exists=False)
        monkeypatch.setattr(vectorstore, "get_qdrant_client", lambda: fake_client)

        with pytest.raises(EmptyCorpusError):
            search_chunks(query_vector=[0.1, 0.2, 0.3], limit=5)

        assert fake_client.query_points_calls == []

    def test_error_message_names_the_collection(self, monkeypatch):
        fake_client = _FakeQdrantClient(collection_exists=False)
        monkeypatch.setattr(vectorstore, "get_qdrant_client", lambda: fake_client)

        with pytest.raises(EmptyCorpusError, match="papers"):
            search_chunks(query_vector=[0.1, 0.2, 0.3], limit=5)


class TestSearchChunksEmptyButExistingCollection:
    """The EMPTY-but-exists case: collection created, zero points indexed."""

    def test_returns_empty_list_without_raising(self, monkeypatch):
        fake_client = _FakeQdrantClient(collection_exists=True, points=[])
        monkeypatch.setattr(vectorstore, "get_qdrant_client", lambda: fake_client)

        hits = search_chunks(query_vector=[0.1, 0.2, 0.3], limit=5)

        assert hits == []


class TestSearchChunksNormalHits:
    """Sanity check that the guard doesn't break the existing happy path."""

    def test_returns_points_when_collection_has_hits(self, monkeypatch):
        fake_points = ["hit-1", "hit-2"]
        fake_client = _FakeQdrantClient(collection_exists=True, points=fake_points)
        monkeypatch.setattr(vectorstore, "get_qdrant_client", lambda: fake_client)

        hits = search_chunks(query_vector=[0.1, 0.2, 0.3], limit=5)

        assert hits == fake_points
