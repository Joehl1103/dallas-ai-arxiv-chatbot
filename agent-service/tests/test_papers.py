"""GET /papers corpus snapshot (added in PR #36)."""
from __future__ import annotations

from app import main


def test_papers_reports_indexed_corpus(client, monkeypatch):
    monkeypatch.setattr(
        main,
        "list_indexed_papers",
        lambda: [
            {"arxiv_id": "2004.04906", "title": "Dense Passage Retrieval"},
            {"arxiv_id": "2005.11401", "title": "Retrieval-Augmented Generation"},
        ],
    )

    response = client.get("/papers")

    assert response.status_code == 200
    body = response.json()
    assert body["paper_count"] == 2
    assert body["arxiv_ids"] == ["2004.04906", "2005.11401"]
    assert body["papers"][0]["title"] == "Dense Passage Retrieval"


def test_papers_empty_when_nothing_indexed(client, monkeypatch):
    monkeypatch.setattr(main, "list_indexed_papers", lambda: [])

    response = client.get("/papers")

    assert response.status_code == 200
    body = response.json()
    assert body["paper_count"] == 0
    assert body["arxiv_ids"] == []
    assert body["papers"] == []
