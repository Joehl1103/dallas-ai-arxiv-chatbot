"""
GET /corpus — the seed-corpus + indexed-status union route (issue #65).

Hermetic: list_indexed_arxiv_ids and fetch_metadata are monkeypatched on the
`app.main` module (where they are imported into), so no Qdrant and no live
arXiv network call happens in these tests.
"""
from __future__ import annotations

from app import main
from app.arxiv_metadata import PaperMetadata
from app.settings import DEFAULT_ARXIV_IDS


def make_metadata(arxiv_id: str, title: str) -> PaperMetadata:
    """Build a minimal PaperMetadata row for a test double."""
    return PaperMetadata(
        arxiv_id=arxiv_id,
        title=title,
        abstract=f"Abstract for {arxiv_id}.",
        authors=["Test Author"],
        published="2020-01-01T00:00:00Z",
    )


def test_corpus_before_ingestion_all_rows_not_indexed(client, monkeypatch):
    """Before anything is ingested, /corpus still lists the full seed corpus, all not indexed."""
    monkeypatch.setattr(main, "list_indexed_arxiv_ids", lambda: [])
    monkeypatch.setattr(
        main,
        "fetch_metadata",
        lambda ids: {
            arxiv_id: make_metadata(arxiv_id, f"Title for {arxiv_id}")
            for arxiv_id in ids
        },
    )

    response = client.get("/corpus")

    assert response.status_code == 200
    body = response.json()
    assert len(body["papers"]) == len(DEFAULT_ARXIV_IDS)
    assert all(paper["indexed"] is False for paper in body["papers"])
    returned_ids = {paper["arxiv_id"] for paper in body["papers"]}
    assert returned_ids == set(DEFAULT_ARXIV_IDS)


def test_corpus_after_ingestion_seed_papers_marked_indexed(client, monkeypatch):
    """Once Qdrant reports seed ids as indexed, those rows flip to indexed: true."""
    monkeypatch.setattr(main, "list_indexed_arxiv_ids", lambda: DEFAULT_ARXIV_IDS)
    monkeypatch.setattr(
        main,
        "fetch_metadata",
        lambda ids: {
            arxiv_id: make_metadata(arxiv_id, f"Title for {arxiv_id}")
            for arxiv_id in ids
        },
    )

    response = client.get("/corpus")

    assert response.status_code == 200
    body = response.json()
    assert all(paper["indexed"] is True for paper in body["papers"])


def test_corpus_includes_non_seed_indexed_paper_as_extra_row(client, monkeypatch):
    """An on-demand-ingested paper outside the seed list appears as an extra row."""
    extra_id = "9999.99999"
    monkeypatch.setattr(
        main, "list_indexed_arxiv_ids", lambda: [*DEFAULT_ARXIV_IDS, extra_id]
    )
    monkeypatch.setattr(
        main,
        "fetch_metadata",
        lambda ids: {
            arxiv_id: make_metadata(arxiv_id, f"Title for {arxiv_id}")
            for arxiv_id in ids
        },
    )

    response = client.get("/corpus")

    assert response.status_code == 200
    body = response.json()
    assert len(body["papers"]) == len(DEFAULT_ARXIV_IDS) + 1
    extra_row = next(p for p in body["papers"] if p["arxiv_id"] == extra_id)
    assert extra_row["indexed"] is True


def test_corpus_row_shape_matches_contract(client, monkeypatch):
    """Each row is exactly {arxiv_id, title, abstract, authors, published, indexed}."""
    monkeypatch.setattr(main, "list_indexed_arxiv_ids", lambda: [])
    monkeypatch.setattr(
        main,
        "fetch_metadata",
        lambda ids: {
            arxiv_id: make_metadata(arxiv_id, f"Title for {arxiv_id}")
            for arxiv_id in ids
        },
    )

    response = client.get("/corpus")

    body = response.json()
    first_row = body["papers"][0]
    assert set(first_row.keys()) == {
        "arxiv_id",
        "title",
        "abstract",
        "authors",
        "published",
        "indexed",
    }
    assert isinstance(first_row["authors"], list)


def test_corpus_degrades_gracefully_when_arxiv_fetch_fails(client, monkeypatch):
    """
    If the arXiv metadata fetch fails entirely (fetch_metadata returns {}),
    /corpus still returns 200 with every row present, real indexed status,
    and empty metadata fields — never a 502.
    """
    monkeypatch.setattr(main, "list_indexed_arxiv_ids", lambda: DEFAULT_ARXIV_IDS)
    monkeypatch.setattr(main, "fetch_metadata", lambda ids: {})

    response = client.get("/corpus")

    assert response.status_code == 200
    body = response.json()
    assert len(body["papers"]) == len(DEFAULT_ARXIV_IDS)
    for paper in body["papers"]:
        assert paper["indexed"] is True
        assert paper["title"] == ""
        assert paper["abstract"] == ""
        assert paper["authors"] == []
        assert paper["published"] == ""
