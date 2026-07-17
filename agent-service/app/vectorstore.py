import atexit
from functools import lru_cache

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    MatchValue,
    PointStruct,
    ScoredPoint,
    VectorParams,
)

COLLECTION_NAME = "papers"
COLLECTION_SENTENCE_WINDOW = "papers_sentence_window"
VECTOR_DB_PATH = "./qdrant_data"


class EmptyCorpusError(RuntimeError):
    """Raised when a search is attempted against a Qdrant collection that
    does not exist yet — i.e. no papers have ever been ingested.

    This is a semantic "nothing to search" signal, distinct from a normal
    zero-hit search (an existing-but-empty collection just returns no
    chunks, which is not an error). Callers (ultimately POST /ask in
    app/main.py) are expected to map this to a client-facing "ingest the
    corpus first" response rather than letting the raw Qdrant
    "Collection not found" error surface as an opaque 500.
    """


@lru_cache(maxsize=1)
def get_qdrant_client() -> QdrantClient:
    return QdrantClient(path=VECTOR_DB_PATH)


def ensure_collection(vector_size: int, collection_name: str = COLLECTION_NAME) -> None:
    if vector_size <= 0:
        raise ValueError("Vector size must be a positive integer.")

    client = get_qdrant_client()
    if client.collection_exists(collection_name):
        return

    client.create_collection(
        collection_name=collection_name,
        vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
    )


def list_indexed_arxiv_ids(collection_name: str = COLLECTION_NAME) -> list[str]:
    """
    Return the distinct arxiv_ids currently indexed in the papers collection.

    Walks the collection in pages (scroll) and collects unique arxiv_id values.

    Example:
        list_indexed_arxiv_ids()  # -> ["2004.04906", "2005.11401"]
    """
    client = get_qdrant_client()
    if not client.collection_exists(collection_name):
        return []

    ids: set[str] = set()
    offset = None
    while True:
        points, offset = client.scroll(
            collection_name=collection_name,
            limit=256,
            with_payload=["arxiv_id"],
            with_vectors=False,
            offset=offset,
        )
        for point in points:
            arxiv_id = (point.payload or {}).get("arxiv_id")
            if arxiv_id:
                ids.add(str(arxiv_id))
        if offset is None:
            break
    return sorted(ids)


def list_indexed_papers(collection_name: str = COLLECTION_NAME) -> list[dict[str, str]]:
    """
    Distinct papers in the index with a display title (one scroll hit per arxiv_id).

    Example:
        list_indexed_papers()  # -> [{"arxiv_id": "2004.04906", "title": "DPR ..."}, ...]
    """
    client = get_qdrant_client()
    if not client.collection_exists(collection_name):
        return []

    by_id: dict[str, str] = {}
    offset = None
    while True:
        points, offset = client.scroll(
            collection_name=collection_name,
            limit=256,
            with_payload=["arxiv_id", "title"],
            with_vectors=False,
            offset=offset,
        )
        for point in points:
            payload = point.payload or {}
            arxiv_id = str(payload.get("arxiv_id", "")).strip()
            if not arxiv_id or arxiv_id in by_id:
                continue
            title = str(payload.get("title", "")).strip() or arxiv_id
            by_id[arxiv_id] = title
        if offset is None:
            break

    return [{"arxiv_id": aid, "title": by_id[aid]} for aid in sorted(by_id)]


def paper_exists(arxiv_id: str, collection_name: str = COLLECTION_NAME) -> bool:
    """
    Return True if at least one chunk for this arxiv_id is already indexed.

    Used to make ingestion idempotent: if a paper is already on the shelf, we can
    skip the expensive download/chunk/embed work.

    Example:
        if paper_exists("2004.04906"):
            ...  # skip re-indexing
    """
    client = get_qdrant_client()
    if not client.collection_exists(collection_name):
        return False

    points, _ = client.scroll(
        collection_name=collection_name,
        scroll_filter=Filter(
            must=[FieldCondition(key="arxiv_id", match=MatchValue(value=arxiv_id))]
        ),
        limit=1,
        with_payload=False,
        with_vectors=False,
    )
    return len(points) > 0


def upsert_chunks(points: list[PointStruct], collection_name: str = COLLECTION_NAME) -> int:
    if not points:
        return 0

    client = get_qdrant_client()
    client.upsert(collection_name=collection_name, points=points)
    return len(points)


def corpus_is_empty(collection_name: str = COLLECTION_NAME) -> bool:
    """
    Return True if there is nothing to search in the given collection.

    Two ways the corpus can have nothing to search, both meaning "ingest
    first" to the user:
      1. the collection was never created (a truly fresh machine), which
         would otherwise blow up with a raw "Collection not found" error
         deep in the Qdrant client; and
      2. the collection exists but holds zero points (created once, then
         emptied or never populated) — the common state before a first
         ingest, which would otherwise return no chunks and let the agent
         answer with no context at all.

    Extracted out of search_chunks so callers that need to know "is there
    anything to search" ahead of time (e.g. POST /ask's pre-flight check,
    issue #86) can ask the same question without duplicating the logic.

    Example:
        if corpus_is_empty():
            raise EmptyCorpusError("Collection papers has no ingested papers.")
    """
    client = get_qdrant_client()

    if not client.collection_exists(collection_name):
        return True

    point_count = client.count(collection_name=collection_name).count
    if point_count == 0:
        return True

    return False


def search_chunks(
    query_vector: list[float],
    limit: int,
    arxiv_id: str | None = None,
    collection_name: str = COLLECTION_NAME,
) -> list[ScoredPoint]:
    if not query_vector:
        return []
    if limit <= 0:
        return []

    # See corpus_is_empty() for the two cases this covers. Both raise
    # EmptyCorpusError so POST /ask/sentence-window (which calls this
    # function directly) can return the same clear 409.
    if corpus_is_empty(collection_name):
        raise EmptyCorpusError(f"Collection {collection_name} has no ingested papers.")

    client = get_qdrant_client()
    query_filter: Filter | None = None
    if arxiv_id:
        query_filter = Filter(
            must=[
                FieldCondition(
                    key="arxiv_id",
                    match=MatchValue(value=arxiv_id),
                )
            ]
        )

    response = client.query_points(
        collection_name=collection_name,
        query=query_vector,
        query_filter=query_filter,
        limit=limit,
        with_payload=True,
        with_vectors=False,
    )
    return list(response.points)


def _close_cached_client() -> None:
    try:
        client = get_qdrant_client()
        client.close()
    except Exception:
        # Ignore shutdown-time cleanup errors.
        return

def delete_paper_points(collection_name: str, arxiv_id: str) -> None:
    """ Remove every point belonging to one paper (used before force re-index"""
    from qdrant_client.models import Filter, FieldCondition, MatchValue
    client = get_qdrant_client()
    client.delete(
        collection_name=collection_name,
        points_selector=Filter(
            must=[FieldCondition(key="arxiv_id", match=MatchValue(value=arxiv_id))]
        ),
    )

atexit.register(_close_cached_client)
