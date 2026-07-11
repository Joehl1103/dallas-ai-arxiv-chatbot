from __future__ import annotations

"""
Method B ingestion: sentence-window retrieval indexing.

Index unit: single sentence (embedded for precise retrieval).
Context unit: sentence +/- window neighbors (stored as window_text for the LLM).

Collection: `papers_sentence_window` in embedded Qdrant.
"""

from dataclasses import dataclass
from uuid import NAMESPACE_URL, uuid5

from qdrant_client.models import PointStruct

from app.ingest.loader import load_many
from app.ingest.models import PaperDocument
from app.ingest.sentence_splitter import build_window_text, split_sentences
from app.providers.base import EmbeddingProvider
from app.providers.factory import get_embedder
from app.vectorstore import (
    COLLECTION_SENTENCE_WINDOW,
    ensure_collection,
    paper_exists,
    upsert_chunks,
    delete_paper_points
    )

DEFAULT_WINDOW_SIZE = 2


@dataclass(frozen=True)
class SentenceWindowRecord:
    id: str
    sentence_text: str
    window_text: str
    title: str
    arxiv_id: str
    section: str
    sentence_index: int


def build_sentence_window_records(
    documents: list[PaperDocument],
    window_size: int = DEFAULT_WINDOW_SIZE,
) -> list[SentenceWindowRecord]:
    records: list[SentenceWindowRecord] = []
    for doc in documents:
        for section in doc.sections:
            sentences = split_sentences(section.text)
            for sentence_index, sentence in enumerate(sentences):
                window_text = build_window_text(sentences, sentence_index, window_size)
                if not window_text:
                    continue
                stable_key = (
                    f"sw:{doc.arxiv_id}:{section.section_title}:{sentence_index}:{sentence[:80]}"
                )
                chunk_id = str(uuid5(NAMESPACE_URL, stable_key))
                records.append(
                    SentenceWindowRecord(
                        id=chunk_id,
                        sentence_text=sentence,
                        window_text=window_text,
                        title=doc.title,
                        arxiv_id=doc.arxiv_id,
                        section=section.section_title,
                        sentence_index=sentence_index,
                    )
                )
    return records


def ingest_arxiv_ids_sentence_window(
    arxiv_ids: list[str],
    force: bool = False,
    window_size: int = DEFAULT_WINDOW_SIZE,
) -> dict[str, object]:
    """Index papers with sentence-window strategy (Method B)."""
    requested = list(arxiv_ids)
    if force:
        to_process = requested
        for aid in to_process:
            if paper_exists(aid):
                delete_paper_points(COLLECTION_SENTENCE_WINDOW, aid)
    else:
        to_process = [
            aid
            for aid in requested
            if not paper_exists(aid, collection_name=COLLECTION_SENTENCE_WINDOW)
        ]
    skipped = [aid for aid in requested if aid not in to_process]

    if not to_process:
        return {
            "method": "B",
            "strategy": "sentence_window",
            "requested": requested,
            "indexed": [],
            "skipped_already_indexed": skipped,
            "papers_loaded": 0,
            "total_sections": 0,
            "total_sentences": 0,
            "vector_size": 0,
            "window_size": window_size,
        }

    documents = load_many(to_process)
    records = build_sentence_window_records(documents, window_size=window_size)
    if not records:
        raise ValueError("No sentence-window records were produced from the provided papers.")

    texts = [record.sentence_text for record in records]
    embedder = get_embedder()
    embeddings = _embed_in_batches(embedder, texts, batch_size=32)
    if not embeddings:
        raise ValueError("Embedding provider returned no embeddings.")
    if len(embeddings) != len(records):
        raise ValueError(
            "Embedding count mismatch: expected "
            f"{len(records)}, got {len(embeddings)}."
        )

    vector_size = len(embeddings[0])
    if vector_size == 0:
        raise ValueError("Embedding vectors are empty.")

    ensure_collection(vector_size=vector_size, collection_name=COLLECTION_SENTENCE_WINDOW)

    points: list[PointStruct] = []
    for record, vector in zip(records, embeddings):
        if len(vector) != vector_size:
            raise ValueError("Inconsistent embedding dimension detected.")
        points.append(
            PointStruct(
                id=record.id,
                vector=vector,
                payload={
                    "sentence_text": record.sentence_text,
                    "window_text": record.window_text,
                    "text": record.window_text,
                    "title": record.title,
                    "arxiv_id": record.arxiv_id,
                    "section": record.section,
                    "sentence_index": record.sentence_index,
                    "retrieval_method": "sentence_window",
                },
            )
        )

    batch_size = 64
    upserted = 0
    for start in range(0, len(points), batch_size):
        batch = points[start : start + batch_size]
        upserted += upsert_chunks(batch, collection_name=COLLECTION_SENTENCE_WINDOW)

    total_sections = sum(len(doc.sections) for doc in documents)
    return {
        "method": "B",
        "strategy": "sentence_window",
        "requested": requested,
        "indexed": [doc.arxiv_id for doc in documents],
        "skipped_already_indexed": skipped,
        "papers_loaded": len(documents),
        "total_sections": total_sections,
        "total_sentences": upserted,
        "vector_size": vector_size,
        "window_size": window_size,
    }


def _embed_in_batches(
    embedder: EmbeddingProvider,
    texts: list[str],
    batch_size: int,
) -> list[list[float]]:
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
