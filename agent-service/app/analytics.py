from __future__ import annotations

"""
End-user corpus analytics.

Shows how indexed papers relate to each other — which datasets and baselines are
shared across multiple papers. Computed from stored summary fields only (no LLM).
"""

from pydantic import BaseModel

from app.agents.summarizer import PROMPT_VERSION
from app.settings import get_settings
from app.summary_store import list_summaries
from app.vectorstore import list_indexed_arxiv_ids


class SharedItem(BaseModel):
    name: str
    arxiv_ids: list[str]


class CorpusAnalytics(BaseModel):
    paper_count: int
    papers_with_summary: int
    shared_datasets: list[SharedItem]
    shared_baselines: list[SharedItem]


def _split_names(value: str) -> list[str]:
    """Split a terse comma-separated field into clean names, dropping 'Not found'."""
    if not value:
        return []
    names = []
    for part in value.split(","):
        cleaned = part.strip()
        if cleaned and cleaned.lower() != "not found":
            names.append(cleaned)
    return names


def _shared_items(summaries: list[dict], field_name: str) -> list[SharedItem]:
    """Group a comma-list field by normalized name; keep names used by 2+ papers."""
    by_name: dict[str, list[str]] = {}
    display: dict[str, str] = {}
    for summary in summaries:
        arxiv_id = summary.get("arxiv_id", "")
        raw_value = (summary.get("fields") or {}).get(field_name, "")
        for name in _split_names(raw_value):
            key = name.lower()
            display.setdefault(key, name)
            ids = by_name.setdefault(key, [])
            if arxiv_id and arxiv_id not in ids:
                ids.append(arxiv_id)

    shared = [
        SharedItem(name=display[key], arxiv_ids=ids)
        for key, ids in by_name.items()
        if len(ids) >= 2
    ]
    shared.sort(key=lambda item: len(item.arxiv_ids), reverse=True)
    return shared


def build_corpus_analytics() -> CorpusAnalytics:
    """Assemble corpus-level insights from stored summaries for the active model."""
    model = get_settings().llm_model
    summaries = list_summaries(model, PROMPT_VERSION)
    return CorpusAnalytics(
        paper_count=len(list_indexed_arxiv_ids()),
        papers_with_summary=len(summaries),
        shared_datasets=_shared_items(summaries, "datasets_used"),
        shared_baselines=_shared_items(summaries, "baselines_compared"),
    )
