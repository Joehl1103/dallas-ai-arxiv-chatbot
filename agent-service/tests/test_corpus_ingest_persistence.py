"""End-to-end persistence test: ingestion makes the corpus appear, and it stays.

The bug this pins down (reported against issue #86): "inconsistent behavior
between the Sources page ingestion and the chat sidebar — ingestion causes the
corpus to appear, but the two don't persist."

Both UI surfaces (the Sources page and the chat reference sidebar) render from
the SAME server endpoint, `GET /corpus`, via `useCorpus`. Neither holds a
cross-page cache — each mount does a fresh fetch. So the only thing that makes a
paper "appear in both places and persist across navigation/reload" is the
server: after `POST /ingest`, `GET /corpus` must report that paper as
`indexed: true`, and keep reporting it on every subsequent call.

This test drives the REAL `POST /ingest` and `GET /corpus` FastAPI routes
through TestClient, against a stateful in-memory fake Qdrant. It is the layer
where "persist" actually has meaning — the existing integration suite uses a
STATIC fake agent whose /corpus response never changes after /ingest, so it
cannot catch a disagreement between the two endpoints.

Everything external is faked so the test stays hermetic (no Qdrant on disk, no
Ollama, no arXiv network):
  - `get_qdrant_client` -> a small in-memory store that actually remembers
    upserted points across calls (so ingest genuinely mutates what corpus reads).
  - the arXiv loader -> returns one canned document.
  - the embedder -> returns a fixed-size vector per text.
  - arXiv metadata enrichment -> returns empty metadata (corpus must still 200).
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import main
from app.ingest import pipeline
from app.ingest import pipeline_sentence_window
import app.vectorstore as vectorstore


# The single seed paper this test ingests. Kept off the real DEFAULT_ARXIV_IDS
# assumptions by passing an explicit arxiv_ids body to /ingest.
SEED_ARXIV_ID = "2004.04906"
SEED_TITLE = "Dense Passage Retrieval for Open-Domain Question Answering"


class _FakeScrollPoint:
    """One stored point, exposing the `.payload` attribute that the vectorstore
    scroll helpers read (`list_indexed_arxiv_ids`, `list_indexed_papers`)."""

    def __init__(self, payload: dict) -> None:
        self.payload = payload


class _FakeCountResult:
    """Mirrors QdrantClient.count()'s return value (a `.count` int), which
    `corpus_is_empty` reads."""

    def __init__(self, count: int) -> None:
        self.count = count


class _StatefulFakeQdrant:
    """In-memory Qdrant stand-in that REMEMBERS upserted points per collection.

    This is the crux of the test: unlike the static fakes elsewhere, this fake
    lets `POST /ingest` actually change what a later `GET /corpus` observes, so
    the round-trip (ingest -> corpus reflects it -> stays reflected) is exercised
    for real.
    """

    def __init__(self) -> None:
        # collection_name -> list of _FakeScrollPoint
        self._collections: dict[str, list[_FakeScrollPoint]] = {}

    def collection_exists(self, collection_name: str) -> bool:
        return collection_name in self._collections

    def create_collection(self, collection_name: str, vectors_config: object) -> None:
        # ensure_collection only calls this when the collection is absent.
        self._collections.setdefault(collection_name, [])

    def upsert(self, collection_name: str, points: list) -> None:
        # Store each point's payload so scroll can read arxiv_id/title back out.
        bucket = self._collections.setdefault(collection_name, [])
        for point in points:
            bucket.append(_FakeScrollPoint(dict(point.payload)))

    def count(self, collection_name: str) -> _FakeCountResult:
        points = self._collections.get(collection_name, [])
        return _FakeCountResult(len(points))

    def scroll(
        self,
        collection_name: str,
        limit: int,
        with_payload: object = None,
        with_vectors: bool = False,
        offset: object = None,
    ):
        # Single-page scroll: return everything and signal "no more pages"
        # (offset=None). The real client paginates, but the helpers just loop
        # until offset is None, so one page is a faithful subset of that
        # contract for a small corpus.
        points = self._collections.get(collection_name, [])
        return points, None


@pytest.fixture()
def fake_qdrant(monkeypatch: pytest.MonkeyPatch) -> _StatefulFakeQdrant:
    """Install the stateful fake as the process-wide Qdrant client.

    `get_qdrant_client` is `lru_cache`d, so we clear the cache and patch the
    function to always return our one fake instance — every vectorstore call in
    the request path (ingest upserts, corpus scrolls, count) hits the same
    in-memory store.
    """
    fake = _StatefulFakeQdrant()
    vectorstore.get_qdrant_client.cache_clear()
    monkeypatch.setattr(vectorstore, "get_qdrant_client", lambda: fake)
    return fake


@pytest.fixture()
def fake_ingest_boundaries(monkeypatch: pytest.MonkeyPatch) -> None:
    """Fake the arXiv loader + embedder for BOTH ingest methods so /ingest runs
    end-to-end without network or Ollama, producing one chunk carrying the
    arxiv_id/title payload that corpus later reads back."""

    class _FakeSection:
        def __init__(self, text: str) -> None:
            self.section_title = "Method"
            self.text = text

    class _FakeDocument:
        def __init__(self, arxiv_id: str, title: str) -> None:
            self.arxiv_id = arxiv_id
            self.title = title
            self.text = "DPR learns dense embeddings for questions and passages."
            # ingest_arxiv_ids sums len(doc.sections) for its summary, so the
            # fake doc must expose a sections list like the real PaperDocument.
            self.sections = [_FakeSection(self.text)]

    class _FakeChunkRecord:
        def __init__(self, arxiv_id: str, title: str) -> None:
            self.id = f"{arxiv_id}-chunk-0"
            self.text = "DPR learns dense embeddings for questions and passages."
            self.title = title
            self.arxiv_id = arxiv_id
            self.section = "Method"
            self.chunk_index = 0

    class _FakeEmbedder:
        def embed(self, texts: list[str]) -> list[list[float]]:
            # One 3-dim vector per text; dimension just has to be > 0 and stable.
            return [[0.1, 0.2, 0.3] for _ in texts]

    def fake_load_many(arxiv_ids: list[str]) -> list[_FakeDocument]:
        return [_FakeDocument(aid, SEED_TITLE) for aid in arxiv_ids]

    def fake_build_chunks(documents: list) -> list[_FakeChunkRecord]:
        return [_FakeChunkRecord(doc.arxiv_id, doc.title) for doc in documents]

    # Method A (section chunks) boundaries.
    monkeypatch.setattr(pipeline, "load_many", fake_load_many)
    monkeypatch.setattr(pipeline, "build_chunks", fake_build_chunks)
    monkeypatch.setattr(pipeline, "get_embedder", lambda: _FakeEmbedder())

    # Method B (sentence-window) is best-effort in /ingest (its failure is
    # caught and reported, not fatal). Neutralize it so the test focuses on the
    # Method-A `papers` collection that GET /corpus actually reads from.
    def fake_sentence_window_ingest(arxiv_ids: list[str], force: bool = False) -> dict:
        return {
            "requested": list(arxiv_ids),
            "indexed": [],
            "skipped_already_indexed": [],
        }

    monkeypatch.setattr(
        main, "ingest_arxiv_ids_sentence_window", fake_sentence_window_ingest
    )


@pytest.fixture()
def no_arxiv_metadata(monkeypatch: pytest.MonkeyPatch) -> None:
    """Corpus enrichment calls the arXiv metadata API; fake it to empty so the
    test never hits the network. GET /corpus must still 200 with real indexed
    status even when metadata is unavailable (its graceful-degradation shape)."""

    def fake_fetch_metadata(arxiv_ids: list[str]) -> dict[str, object]:
        # Empty map -> every corpus row takes the "metadata unavailable" branch
        # (title/abstract blank) but still carries a real `indexed` flag.
        return {}

    # main.corpus() calls fetch_metadata (imported into app.main); patch it
    # where it's looked up.
    monkeypatch.setattr(main, "fetch_metadata", fake_fetch_metadata)


def _indexed_flag_for(corpus_body: dict, arxiv_id: str) -> bool | None:
    """Pull the `indexed` flag for one paper out of a GET /corpus response,
    or None if that paper isn't present at all."""
    for paper in corpus_body["papers"]:
        if paper["arxiv_id"] == arxiv_id:
            return paper["indexed"]
    return None


class TestIngestionMakesCorpusAppearAndPersist:
    """The end-to-end contract both UI surfaces depend on."""

    def test_corpus_reflects_ingestion_and_persists_across_repeated_fetches(
        self,
        client: TestClient,
        fake_qdrant: _StatefulFakeQdrant,
        fake_ingest_boundaries: None,
        no_arxiv_metadata: None,
    ) -> None:
        """Full round-trip:

        1. Before ingest, the seed paper is present in /corpus but NOT indexed.
        2. POST /ingest indexes it and reports it in `indexed`.
        3. GET /corpus now reports that paper as indexed: true — this is what
           makes it appear on BOTH the Sources page and the chat sidebar (both
           filter to indexed:true from this same endpoint).
        4. A SECOND GET /corpus still reports it indexed: true — proving it
           persists across navigation/reload (each mount is a fresh fetch, so a
           non-persisting server would drop it here).
        """
        # --- 1. Before ingest: present but not indexed ---------------------
        before = client.get("/corpus")
        assert before.status_code == 200
        before_flag = _indexed_flag_for(before.json(), SEED_ARXIV_ID)
        assert before_flag is False, "seed paper should start un-indexed"

        # --- 2. Ingest the seed paper --------------------------------------
        ingest_response = client.post("/ingest", json={"arxiv_ids": [SEED_ARXIV_ID]})
        assert ingest_response.status_code == 200
        assert SEED_ARXIV_ID in ingest_response.json()["indexed"]

        # --- 3. Corpus now shows it indexed (appears in both UI surfaces) ---
        after = client.get("/corpus")
        assert after.status_code == 200
        after_flag = _indexed_flag_for(after.json(), SEED_ARXIV_ID)
        assert after_flag is True, (
            "after ingest, GET /corpus must report the paper as indexed — this "
            "is the single source of truth the Sources page and chat sidebar "
            "both read"
        )

        # --- 4. Persists across a repeated fetch (navigate away and back) ---
        again = client.get("/corpus")
        assert again.status_code == 200
        again_flag = _indexed_flag_for(again.json(), SEED_ARXIV_ID)
        assert again_flag is True, (
            "a second GET /corpus must STILL report the paper as indexed — a "
            "fresh fetch on remount is exactly what the chat sidebar does after "
            "the user ingested on the Sources page"
        )
