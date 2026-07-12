"""GET /analytics/corpus — shared datasets/baselines across indexed papers."""
from __future__ import annotations

from app import main
from app.analytics import CorpusAnalytics, SharedItem


def test_corpus_analytics_reports_shared_items(client, monkeypatch):
    monkeypatch.setattr(
        main,
        "build_corpus_analytics",
        lambda: CorpusAnalytics(
            paper_count=2,
            papers_with_summary=2,
            shared_datasets=[
                SharedItem(name="Natural Questions", arxiv_ids=["2004.04906", "2005.11401"])
            ],
            shared_baselines=[SharedItem(name="BM25", arxiv_ids=["2004.04906", "2005.11401"])],
        ),
    )

    response = client.get("/analytics/corpus")

    assert response.status_code == 200
    body = response.json()
    assert body["paper_count"] == 2
    assert body["papers_with_summary"] == 2
    assert body["shared_datasets"][0]["name"] == "Natural Questions"
    assert body["shared_baselines"][0]["name"] == "BM25"
