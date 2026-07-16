"""POST /ingest dual-indexes Method A then Method B."""
from __future__ import annotations

from app import main


def test_ingest_runs_method_a_then_method_b(client, monkeypatch):
    calls: list[tuple[str, list[str], bool]] = []

    def fake_a(arxiv_ids, force=False):
        calls.append(("A", list(arxiv_ids), force))
        return {
            "requested": arxiv_ids,
            "indexed": ["2004.04906"],
            "skipped_already_indexed": [],
            "papers_loaded": 1,
            "total_sections": 10,
            "total_chunks": 42,
            "vector_size": 768,
        }

    def fake_b(arxiv_ids, force=False):
        calls.append(("B", list(arxiv_ids), force))
        return {
            "method": "B",
            "strategy": "sentence_window",
            "requested": arxiv_ids,
            "indexed": ["2004.04906"],
            "skipped_already_indexed": [],
            "papers_loaded": 1,
            "total_sections": 10,
            "total_sentences": 200,
            "vector_size": 768,
            "window_size": 2,
        }

    monkeypatch.setattr(main, "ingest_arxiv_ids", fake_a)
    monkeypatch.setattr(main, "ingest_arxiv_ids_sentence_window", fake_b)

    response = client.post(
        "/ingest",
        json={"arxiv_ids": ["2004.04906"], "force": False},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["strategy"] == "dual_ab"
    assert body["requested"] == ["2004.04906"]
    assert body["indexed"] == ["2004.04906"]
    assert body["papers_loaded"] == 1
    assert body["total_chunks"] == 42
    assert body["method_a"]["total_chunks"] == 42
    assert body["method_b"]["total_sentences"] == 200
    assert calls == [
        ("A", ["2004.04906"], False),
        ("B", ["2004.04906"], False),
    ]


def test_merge_dual_ingest_unions_indexed_and_intersects_skipped():
    method_a = {
        "requested": ["a", "b"],
        "indexed": ["a"],
        "skipped_already_indexed": ["b"],
        "papers_loaded": 1,
        "total_sections": 5,
        "total_chunks": 10,
        "vector_size": 768,
    }
    method_b = {
        "requested": ["a", "b"],
        "indexed": ["b"],
        "skipped_already_indexed": ["a"],
        "papers_loaded": 1,
        "total_sections": 5,
        "total_sentences": 50,
        "vector_size": 768,
    }
    merged = main._merge_dual_ingest(method_a, method_b)
    assert merged["strategy"] == "dual_ab"
    assert merged["indexed"] == ["a", "b"]
    assert merged["skipped_already_indexed"] == []
    assert merged["method_a"] is method_a
    assert merged["method_b"] is method_b


def test_ingest_propagates_force_true_to_both_methods(client, monkeypatch):
    """force=true must reach BOTH Method A and Method B, otherwise a forced
    re-index would only refresh one collection."""
    # Record the force flag each fake ingest function is called with.
    forces: dict[str, bool] = {}

    def fake_a(arxiv_ids, force=False):
        forces["A"] = force
        return {"requested": arxiv_ids, "indexed": [], "skipped_already_indexed": []}

    def fake_b(arxiv_ids, force=False):
        forces["B"] = force
        return {"requested": arxiv_ids, "indexed": [], "skipped_already_indexed": []}

    monkeypatch.setattr(main, "ingest_arxiv_ids", fake_a)
    monkeypatch.setattr(main, "ingest_arxiv_ids_sentence_window", fake_b)

    response = client.post(
        "/ingest",
        json={"arxiv_ids": ["2004.04906"], "force": True},
    )

    assert response.status_code == 200
    # Both methods saw force=True — neither silently ran idempotent.
    assert forces == {"A": True, "B": True}


def test_merge_dual_ingest_takes_max_papers_loaded():
    """papers_loaded is the max across methods, so a paper loaded by only one
    method still counts. Values differ here so max is distinguishable from min."""
    method_a = {"papers_loaded": 2}
    method_b = {"papers_loaded": 5}
    merged = main._merge_dual_ingest(method_a, method_b)
    assert merged["papers_loaded"] == 5


def test_merge_dual_ingest_falls_back_to_method_b_when_a_is_empty():
    """When Method A returns no requested/vector_size (e.g. it was a no-op),
    the merged envelope falls back to Method B's values rather than blanks."""
    method_a: dict[str, object] = {}
    method_b = {
        "requested": ["2004.04906"],
        "vector_size": 768,
    }
    merged = main._merge_dual_ingest(method_a, method_b)
    assert merged["requested"] == ["2004.04906"]
    assert merged["vector_size"] == 768


def test_ingest_returns_method_a_results_when_method_b_raises(client, monkeypatch):
    """If Method A persists to Qdrant but Method B then raises, the caller must
    still see Method A's real success state via HTTP 200 — not a 500 that hides
    completed work and forces a retry loop that only re-runs (the already-broken)
    Method B."""

    def fake_a(arxiv_ids, force=False):
        return {
            "requested": arxiv_ids,
            "indexed": ["2004.04906"],
            "skipped_already_indexed": [],
            "papers_loaded": 1,
            "total_sections": 10,
            "total_chunks": 42,
            "vector_size": 768,
        }

    def fake_b_raises(arxiv_ids, force=False):
        raise ValueError("embedding dimension mismatch")

    monkeypatch.setattr(main, "ingest_arxiv_ids", fake_a)
    monkeypatch.setattr(main, "ingest_arxiv_ids_sentence_window", fake_b_raises)

    response = client.post(
        "/ingest",
        json={"arxiv_ids": ["2004.04906"], "force": False},
    )

    assert response.status_code == 200
    body = response.json()
    # Method A's real results survive Method B's failure.
    assert body["indexed"] == ["2004.04906"]
    assert body["total_chunks"] == 42
    assert body["method_a"]["total_chunks"] == 42
    # Method B's failure is surfaced, not silently dropped.
    assert "error" in body["method_b"]
    assert "embedding dimension mismatch" in body["method_b"]["error"]
