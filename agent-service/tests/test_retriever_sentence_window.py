"""Method B retriever: sentence-window retrieval + window de-duplication.

These tests exercise `retrieve_sentence_window_chunks` in isolation. Its two
external boundaries — the embedder and the Qdrant search — are monkeypatched on
the retriever module itself, so no Ollama and no Qdrant are touched. This is the
Method B path that dual ingest (issue #52) wires into POST /ingest, so its dedup
loop is worth locking down.
"""
from __future__ import annotations

import pytest

from app.agents import retriever_sentence_window as rsw


class FakeHit:
    """Minimal stand-in for a Qdrant ScoredPoint: the retriever reads only
    .id, .score, and .payload."""

    def __init__(self, point_id, score, payload):
        self.id = point_id
        self.score = score
        self.payload = payload


class FakeEmbedder:
    """Returns a fixed query vector, or an empty batch to simulate failure."""

    def __init__(self, vectors):
        self._vectors = vectors

    def embed(self, texts):
        return self._vectors


def _patch_embedder(monkeypatch, vectors):
    """Point get_embedder() at a FakeEmbedder returning `vectors`."""
    monkeypatch.setattr(rsw, "get_embedder", lambda: FakeEmbedder(vectors))


def _patch_search(monkeypatch, hits):
    """Make search_chunks() return `hits`, ignoring its arguments."""
    def fake_search(**kwargs):
        return hits

    monkeypatch.setattr(rsw, "search_chunks", fake_search)


def _make_hit(point_id, *, arxiv_id, section, text, score=0.9):
    """Build a FakeHit whose payload carries the fields the retriever reads."""
    payload = {
        "window_text": text,
        "title": "Dense Passage Retrieval",
        "arxiv_id": arxiv_id,
        "section": section,
        "sentence_index": point_id,
        "sentence_text": text,
    }
    return FakeHit(point_id=point_id, score=score, payload=payload)


class TestQueryGuards:
    """Empty query and embedding-failure paths."""

    def test_blank_query_returns_empty_without_searching(self, monkeypatch):
        # A whitespace-only query short-circuits before embedding or searching.
        def explode(**kwargs):
            raise AssertionError("search_chunks should not be called")

        monkeypatch.setattr(rsw, "search_chunks", explode)

        result = rsw.retrieve_sentence_window_chunks("   ")

        assert result == []

    def test_raises_when_embedder_returns_no_vector(self, monkeypatch):
        # An empty embedding batch is a provider failure, not an empty result.
        _patch_embedder(monkeypatch, [])

        with pytest.raises(ValueError):
            rsw.retrieve_sentence_window_chunks("how is DPR trained?")

    def test_raises_when_query_vector_is_empty(self, monkeypatch):
        # A present-but-empty vector is also a failure.
        _patch_embedder(monkeypatch, [[]])

        with pytest.raises(ValueError):
            rsw.retrieve_sentence_window_chunks("how is DPR trained?")


class TestWindowDedup:
    """The dedup loop: identical windows collapse, and k caps the result."""

    def test_collapses_duplicate_windows(self, monkeypatch):
        # Two hits share arxiv_id + section + identical text, so they form one
        # window and must dedup down to a single chunk.
        _patch_embedder(monkeypatch, [[0.1, 0.2, 0.3]])
        duplicate_a = _make_hit(1, arxiv_id="2004.04906", section="Method", text="same window")
        duplicate_b = _make_hit(2, arxiv_id="2004.04906", section="Method", text="same window")
        _patch_search(monkeypatch, [duplicate_a, duplicate_b])

        result = rsw.retrieve_sentence_window_chunks("query", k=5)

        assert len(result) == 1

    def test_distinct_windows_are_kept(self, monkeypatch):
        # Different sections produce different window keys, so both survive.
        _patch_embedder(monkeypatch, [[0.1, 0.2, 0.3]])
        method_hit = _make_hit(1, arxiv_id="2004.04906", section="Method", text="window one")
        results_hit = _make_hit(2, arxiv_id="2004.04906", section="Results", text="window two")
        _patch_search(monkeypatch, [method_hit, results_hit])

        result = rsw.retrieve_sentence_window_chunks("query", k=5)

        assert len(result) == 2

    def test_caps_result_at_k(self, monkeypatch):
        # Three distinct windows but k=2 — the loop breaks after two.
        _patch_embedder(monkeypatch, [[0.1, 0.2, 0.3]])
        hits = [
            _make_hit(1, arxiv_id="2004.04906", section="A", text="one"),
            _make_hit(2, arxiv_id="2004.04906", section="B", text="two"),
            _make_hit(3, arxiv_id="2004.04906", section="C", text="three"),
        ]
        _patch_search(monkeypatch, hits)

        result = rsw.retrieve_sentence_window_chunks("query", k=2)

        assert len(result) == 2
