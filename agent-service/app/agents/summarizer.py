from __future__ import annotations

"""
Per-paper structured summary with TERSE, comparable fields.

Core idea:
    For each field we (1) retrieve the most relevant chunks for a targeted query, then
    (2) ask the LLM to extract ONE concise value from only those chunks. Datasets and
    baselines come back as comma-separated name lists, which makes them easy to compare
    across papers (see analytics). The result is persisted in the summary store so the
    expensive work runs at most once per (paper, model, prompt_version).

Input:
    arxiv_id of an already-ingested paper.
Output:
    PaperSummary(arxiv_id, title, fields, sources, cached)

Example:
    s = summarize_paper("2004.04906")
    s.fields.datasets_used   # -> "Natural Questions, TriviaQA, WebQuestions, ..."
    s.cached                 # -> True on repeat calls (served from the store)
"""

from pydantic import BaseModel

from app.agents.qa import SourceCitation
from app.agents.retriever import RetrievedChunk, retrieve_chunks
from app.providers.factory import get_llm
from app.settings import get_settings
from app.summary_store import get_summary, save_summary

# Bump when FIELD_SPECS or the prompt changes, so stored summaries keyed by this
# version are no longer served (they recompute automatically).
PROMPT_VERSION = "v4"

# Each field: a retrieval query (what chunks to fetch) + an extraction instruction
# (what concise value to output from those chunks). A field may set its own "k" to
# widen retrieval when the answer tends to sit just past the default cutoff (e.g.
# results tables that rank lower than setup/dataset sections).
FIELD_SPECS: dict[str, dict[str, str | int]] = {
    "datasets_used": {
        "query": "What datasets are used for training and evaluation in this paper?",
        "instruction": (
            "List ONLY the dataset names, separated by commas. No sentences, no counts, "
            "no explanation. If none are stated, output exactly: Not found"
        ),
    },
    "baselines_compared": {
        "query": "What baseline methods or systems does this paper compare against?",
        "instruction": (
            "List ONLY the baseline method/system names, separated by commas. No sentences. "
            "If none are stated, output exactly: Not found"
        ),
    },
    "main_result": {
        "query": (
            "main results table: passage retrieval accuracy (top-20 or top-100) of the proposed "
            "method versus BM25 or other baselines on benchmark datasets such as Natural Questions; "
            "reported percentages and scores"
        ),
        "k": 10,
        "instruction": (
            "Write ONE sentence (max 35 words) stating the paper's headline quantitative result. "
            "You MUST include all of: (1) the metric name (e.g. top-20 retrieval accuracy), "
            "(2) the dataset name, (3) the proposed method's score, and (4) the main baseline "
            "score for comparison if present in the context. Example format: "
            "'On Natural Questions top-20 retrieval, DPR reaches 78.4% vs 59.1% for BM25.' "
            "Use numbers exactly as written in the context. If any required piece is missing, "
            "output exactly: Not found"
        ),
    },
    "method_summary": {
        "query": (
            "proposed method architecture: question encoder, passage encoder, BERT, dual-encoder, "
            "training with in-batch negatives, contrastive learning, dot-product similarity, "
            "dense retrieval model"
        ),
        "k": 6,
        "instruction": (
            "Write ONE sentence (max 35 words) describing WHAT method this paper proposes: "
            "name it, state the architecture (e.g. dual encoders), and how it is trained. "
            "Do NOT compare to baselines, do NOT describe advantages over other methods, "
            "and do NOT quote result numbers. If the method is not described, output exactly: "
            "Not found"
        ),
    },
    "limitations": {
        "query": "What limitations or weaknesses does this paper acknowledge?",
        "instruction": (
            "State the main acknowledged limitation in ONE short sentence. If none are "
            "stated, output exactly: Not found"
        ),
    },
}


class SummaryFields(BaseModel):
    datasets_used: str
    baselines_compared: str
    main_result: str
    method_summary: str
    limitations: str


class PaperSummary(BaseModel):
    arxiv_id: str
    title: str
    fields: SummaryFields
    sources: list[SourceCitation]
    cached: bool = False


def summarize_paper(
    arxiv_id: str,
    k: int = 4,
    force_refresh: bool = False,
) -> PaperSummary | None:
    """
    Build a terse, structured summary for one ingested paper, served from the store
    on repeat calls.

    Flow:
        1) Unless force_refresh, return the stored summary instantly (cached=True).
        2) Otherwise, per field: retrieve chunks -> extract one concise value, then
           save the assembled summary and return it (cached=False).

    Input:
        arxiv_id: e.g. "2004.04906"
        k: chunks retrieved per field
        force_refresh: recompute and overwrite the stored summary
    Output:
        PaperSummary, or None if the paper is not indexed (no chunks for any field).

    Example:
        summarize_paper("2004.04906")            # first call: slow, stores result
        summarize_paper("2004.04906").cached     # later calls: True, instant
    """
    model = get_settings().llm_model

    if not force_refresh:
        stored = get_summary(arxiv_id, model, PROMPT_VERSION)
        if stored is not None:
            return PaperSummary(**stored).model_copy(update={"cached": True})

    field_answers: dict[str, str] = {}
    sources_by_chunk: dict[str, RetrievedChunk] = {}
    title = ""
    found_any = False

    for field_name, spec in FIELD_SPECS.items():
        field_k = int(spec.get("k", k))
        chunks = retrieve_chunks(query=str(spec["query"]), k=field_k, arxiv_id=arxiv_id)
        if not chunks:
            field_answers[field_name] = "Not found"
            continue

        found_any = True
        if not title and chunks[0].title:
            title = chunks[0].title

        prompt = _build_field_prompt(str(spec["instruction"]), chunks)
        value = get_llm().generate(prompt).strip()
        field_answers[field_name] = value or "Not found"

        for chunk in chunks:
            existing = sources_by_chunk.get(chunk.chunk_id)
            if existing is None or chunk.score > existing.score:
                sources_by_chunk[chunk.chunk_id] = chunk

    if not found_any:
        return None

    summary = PaperSummary(
        arxiv_id=arxiv_id,
        title=title,
        fields=SummaryFields(**field_answers),
        sources=_chunks_to_sources(sources_by_chunk),
        cached=False,
    )
    save_summary(arxiv_id, model, PROMPT_VERSION, summary.model_dump())
    return summary


def _build_field_prompt(instruction: str, chunks: list[RetrievedChunk]) -> str:
    """Grounded, terse-extraction prompt: use only the chunks, output one concise value."""
    context_blocks = [
        f"[{idx}] section={chunk.section}\n{chunk.text}"
        for idx, chunk in enumerate(chunks, start=1)
    ]
    context = "\n\n".join(context_blocks)
    return (
        "You extract one specific fact from research-paper context.\n"
        "Use ONLY the context below. Be extremely concise. Do not add explanation.\n"
        f"Task: {instruction}\n\n"
        f"Context:\n{context}\n\n"
        "Answer:"
    )


def _chunks_to_sources(sources_by_chunk: dict[str, RetrievedChunk]) -> list[SourceCitation]:
    """Sort merged chunks by score (best first), renumber, and convert to citations."""
    ordered = sorted(sources_by_chunk.values(), key=lambda c: c.score, reverse=True)
    sources: list[SourceCitation] = []
    for idx, chunk in enumerate(ordered, start=1):
        sources.append(
            SourceCitation(
                n=idx,
                chunk_id=chunk.chunk_id,
                score=chunk.score,
                title=chunk.title,
                arxiv_id=chunk.arxiv_id,
                section=chunk.section,
                chunk_index=chunk.chunk_index,
                text=chunk.text,
            )
        )
    return sources
