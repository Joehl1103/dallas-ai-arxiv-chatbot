"""Response endpoints now declare Pydantic response models.

These tests lock in the CodeRabbit fix (PR #82): the ingest endpoints and
/analytics/usage previously returned raw dicts, which bypassed FastAPI response
validation + OpenAPI schema generation. They now declare `response_model`, so
the returned payload is coerced/validated against a model on the way out.

Each test drives the real endpoint through the TestClient with its external
boundary faked, then asserts the response matches the declared model shape.
"""
from __future__ import annotations

from app import main


def test_ingest_sentence_window_coerces_single_method_dict(client, monkeypatch):
    """The sentence-window endpoint returns a single-method dict (no strategy /
    method_a / method_b). The IngestResponse model must fill those defaults —
    strategy 'single', empty method envelopes — rather than 500 on a shape
    mismatch."""

    # Fake Method B so no Qdrant/Ollama is touched; return the raw single-method
    # shape the real pipeline produces.
    def fake_b(arxiv_ids, force=False):
        return {
            "requested": arxiv_ids,
            "indexed": ["2004.04906"],
            "skipped_already_indexed": [],
            "papers_loaded": 1,
            "total_sections": 8,
            "vector_size": 768,
        }

    monkeypatch.setattr(main, "ingest_arxiv_ids_sentence_window", fake_b)

    response = client.post(
        "/ingest/sentence-window",
        json={"arxiv_ids": ["2004.04906"], "force": False},
    )

    assert response.status_code == 200
    body = response.json()
    # Defaults supplied by the model for the fields the single-method dict omits.
    assert body["strategy"] == "single"
    assert body["method_a"] == {}
    assert body["method_b"] == {}
    # Pass-through fields survive the coercion.
    assert body["requested"] == ["2004.04906"]
    assert body["indexed"] == ["2004.04906"]
    assert body["vector_size"] == 768


def test_analytics_usage_coerces_to_response_model(client, monkeypatch):
    """/analytics/usage builds its payload from three metric collectors. The
    AnalyticsUsageResponse model must accept those three top-level blocks with
    their dynamic interiors intact."""

    monkeypatch.setattr(main, "snapshot", lambda: {"total_requests": 3})
    monkeypatch.setattr(main, "get_system_metrics", lambda: {"available": False})
    monkeypatch.setattr(main, "get_gpu_metrics", lambda: {"available": True, "gpus": []})

    response = client.get("/analytics/usage")

    assert response.status_code == 200
    body = response.json()
    # The three declared top-level keys are present and carry the collector output.
    assert body["requests"] == {"total_requests": 3}
    assert body["system"] == {"available": False}
    assert body["gpu"] == {"available": True, "gpus": []}
