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
