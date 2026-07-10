from __future__ import annotations

"""
Method A ingestion pipeline (baseline RAG indexing).

Pipeline flow:
1) Load parsed papers (HTML-first, PDF fallback).
2) Chunk each section using fixed-size character windows.
3) Embed each chunk.
4) Upsert vectors + payload to Qdrant collection `papers`.

Example:
    summary = ingest_arxiv_ids(["2004.04906"])
    # summary -> {"papers_loaded": 1, "total_sections": ..., "total_chunks": ..., "vector_size": 768}
"""

from dataclasses import dataclass
from uuid import NAMESPACE_URL, uuid5

from qdrant_client.models import PointStruct

from app.ingest.loader import load_many
from app.ingest.models import PaperDocument
from app.providers.base import EmbeddingProvider
from app.providers.factory import get_embedder
from app.summary_store import delete_summaries_for_paper
from app.vectorstore import ensure_collection, paper_exists, upsert_chunks, delete_paper_points, COLLECTION_NAME


@dataclass(frozen=True)
class ChunkRecord:
    id: str
    text: str
    title: str
    arxiv_id: str
    section: str
    chunk_index: int


def chunk_text(text: str, chunk_size: int = 1200, overlap: int = 200) -> list[str]:
    """
    Split a section into overlapping character chunks.

    Input:
        text: section text
        chunk_size: max chars per chunk
        overlap: shared chars between adjacent chunks
    Output:
        list[str] chunks
    """
    if chunk_size <= 0:
        raise ValueError("chunk_size must be > 0")
    if overlap < 0:
        raise ValueError("overlap must be >= 0")
    if overlap >= chunk_size:
        raise ValueError("overlap must be smaller than chunk_size")

    normalized = text.strip()
    if not normalized:
        return []

    chunks: list[str] = []
    step = chunk_size - overlap
    for start in range(0, len(normalized), step):
        end = start + chunk_size
        chunk = normalized[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(normalized):
            break
    return chunks


def build_chunks(documents: list[PaperDocument]) -> list[ChunkRecord]:
    """
    Convert parsed documents into chunk records with stable IDs.

    Stable IDs allow deterministic re-indexing/debugging because the same
    input section/chunk generates the same UUID5.
    """
    records: list[ChunkRecord] = []
    for doc in documents:
        for section in doc.sections:
            section_chunks = chunk_text(section.text)
            for chunk_index, chunk in enumerate(section_chunks):
                stable_key = f"{doc.arxiv_id}:{section.section_title}:{chunk_index}:{chunk[:120]}"
                chunk_id = str(uuid5(NAMESPACE_URL, stable_key))
                records.append(
                    ChunkRecord(
                        id=chunk_id,
                        text=chunk,
                        title=doc.title,
                        arxiv_id=doc.arxiv_id,
                        section=section.section_title,
                        chunk_index=chunk_index,
                    )
                )
    return records


def ingest_arxiv_ids(arxiv_ids: list[str], force: bool = False) -> dict[str, object]:
    """
    Run Method A indexing for a list of arXiv ids, skipping papers already indexed.

    Input:
        arxiv_ids: e.g. ["2004.04906", "2005.11401"]
        force: when True, re-index even if a paper is already present.
    Output summary:
        requested: the ids that were asked for
        indexed: the ids that were (re)embedded this run
        skipped_already_indexed: the ids skipped because they were already present
        papers_loaded: how many papers were parsed this run
        total_sections: sections found across the parsed papers
        total_chunks: vectors upserted this run
        vector_size: embedding dimension (0 if nothing was indexed)

    Example:
        # First call indexes the paper:
        ingest_arxiv_ids(["2004.04906"])
        # Second call skips it (idempotent):
        ingest_arxiv_ids(["2004.04906"])  # -> skipped_already_indexed: ["2004.04906"]
    """
    requested = list(arxiv_ids)
    if force:
        to_process = requested
        for aid in to_process:
            if paper_exists(aid):
                delete_paper_points(COLLECTION_NAME, aid)
    else:
        to_process = [aid for aid in requested if not paper_exists(aid)]
    skipped = [aid for aid in requested if aid not in to_process]

    if not to_process:
        return {
            "requested": requested,
            "indexed": [],
            "skipped_already_indexed": skipped,
            "papers_loaded": 0,
            "total_sections": 0,
            "total_chunks": 0,
            "vector_size": 0,
        }

    documents = load_many(to_process)
    chunk_records = build_chunks(documents)
    if not chunk_records:
        raise ValueError("No chunks were produced from the provided arXiv papers.")

    texts = [record.text for record in chunk_records]
    embedder = get_embedder()
    embeddings = _embed_in_batches(embedder, texts, batch_size=32)
    if not embeddings:
        raise ValueError("Embedding provider returned no embeddings.")
    if len(embeddings) != len(chunk_records):
        raise ValueError(
            "Embedding count mismatch: expected "
            f"{len(chunk_records)}, got {len(embeddings)}."
        )

    vector_size = len(embeddings[0])
    if vector_size == 0:
        raise ValueError("Embedding vectors are empty.")

    ensure_collection(vector_size=vector_size)

    points: list[PointStruct] = []
    for record, vector in zip(chunk_records, embeddings):
        if len(vector) != vector_size:
            raise ValueError("Inconsistent embedding dimension detected.")
        points.append(
            PointStruct(
                id=record.id,
                vector=vector,
                payload={
                    "text": record.text,
                    "title": record.title,
                    "arxiv_id": record.arxiv_id,
                    "section": record.section,
                    "chunk_index": record.chunk_index,
                },
            )
        )

    batch_size = 64
    upserted = 0
    for start in range(0, len(points), batch_size):
        batch = points[start : start + batch_size]
        upserted += upsert_chunks(batch)

    # A (re)indexed paper's chunks just changed, so any stored summary is stale.
    for doc in documents:
        delete_summaries_for_paper(doc.arxiv_id)

    total_sections = sum(len(doc.sections) for doc in documents)
    return {
        "requested": requested,
        "indexed": [doc.arxiv_id for doc in documents],
        "skipped_already_indexed": skipped,
        "papers_loaded": len(documents),
        "total_sections": total_sections,
        "total_chunks": upserted,
        "vector_size": vector_size,
    }


def _embed_in_batches(
    embedder: EmbeddingProvider,
    texts: list[str],
    batch_size: int,
) -> list[list[float]]:
    """Embed text in batches to reduce memory pressure and improve throughput."""
    if batch_size <= 0:
        raise ValueError("batch_size must be > 0")

    all_vectors: list[list[float]] = []
    for start in range(0, len(texts), batch_size):
        batch = texts[start : start + batch_size]
        vectors = embedder.embed(batch)
        if len(vectors) != len(batch):
            raise ValueError(
                "Embedding count mismatch in batch: expected "
                f"{len(batch)}, got {len(vectors)}."
            )
        all_vectors.extend(vectors)
    return all_vectors
