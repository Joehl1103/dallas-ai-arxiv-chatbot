import logging
import time
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

from pydantic import BaseModel, Field
from fastapi import FastAPI, HTTPException, Request

from agentic_rag.invoke import AgentSkippedRagError, ask_via_graph
from app.agents.qa import AskResult, answer_question_sentence_window
from app.agents.retrieval_debug import RetrievalPeekResult, peek_retrieval_score
from app.agents.summarizer import PaperSummary, summarize_paper
from app.evaluation.compare import CompareEvalResult, run_method_comparison
from app.evaluation.questions import load_eval_questions
from app.ingest.pipeline import ingest_arxiv_ids
from app.ingest.pipeline_sentence_window import ingest_arxiv_ids_sentence_window
from app.analytics import CorpusAnalytics, build_corpus_analytics
from app.metrics import record_cache, record_request, snapshot
from app.settings import DEFAULT_ARXIV_IDS, get_settings
from app.system_metrics import get_gpu_metrics, get_system_metrics
from app.agents.gate import Intent, classify_intent
from app.vectorstore import (
    EmptyCorpusError,
    corpus_is_empty,
    get_qdrant_client,
    list_indexed_arxiv_ids,
    list_indexed_papers,
)
from app.arxiv_metadata import fetch_metadata

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """
    Create the (lru_cache'd) Qdrant client once, before any request thread
    exists.

    Fixes issue #105: without this, two concurrent GET /corpus requests on
    fresh boot can both race the cache miss in get_qdrant_client() and both
    try to construct QdrantClient(path=...). Embedded Qdrant only allows one
    instance to hold the storage folder's file lock, so the loser raises a
    500. Calling get_qdrant_client() here forces creation before the
    threadpool starts serving requests, so later calls just hit the cache.
    """
    get_qdrant_client()
    logger.info("qdrant client initialized")
    yield


app = FastAPI(title="ArXivRAG Backend", lifespan=lifespan)


@app.middleware("http")
async def _metrics_middleware(request: Request, call_next):
    """Time every request and record count/latency/error into the metrics collector."""
    start = time.perf_counter()
    status_code = 500
    try:
        response = await call_next(request)
        status_code = response.status_code
        return response
    finally:
        latency_ms = (time.perf_counter() - start) * 1000.0
        record_request(request.url.path, latency_ms, is_error=status_code >= 500)


@app.get("/health")
def health() -> dict[str, str]:
    """Service health + active model settings."""
    settings = get_settings()
    return {
        "status": "ok",
        "llm_provider": settings.llm_provider,
        "llm_model": settings.llm_model,
        "embed_model": settings.embed_model,
    }


class IngestRequest(BaseModel):
    arxiv_ids: list[str] | None = Field(
        default=None,
        description="Optional custom arXiv IDs to ingest",
    )
    force: bool = Field(
        default=False,
        description="Re-index even if a paper is already present",
    )


class IngestResponse(BaseModel):
    """
    Response envelope shared by /ingest (dual A+B) and /ingest/sentence-window.

    The top-level fields mirror the Method-A-only shape that AgentIngestResult
    in app-backend expects, so this stays backward-compatible. `method_a` and
    `method_b` are passthrough per-method summaries whose internal shape varies
    by ingestion strategy, so they are typed loosely as dicts rather than
    over-modeled here. For the single-method sentence-window endpoint, both
    method fields default to empty.
    """

    strategy: str = Field(
        default="single",
        description="'dual_ab' for /ingest, 'single' for sentence-window only",
    )
    requested: list[str] = Field(default_factory=list)
    indexed: list[str] = Field(default_factory=list)
    skipped_already_indexed: list[str] = Field(default_factory=list)
    papers_loaded: int = 0
    total_sections: int = 0
    total_chunks: int = 0
    vector_size: int = 0
    method_a: dict[str, Any] = Field(default_factory=dict)
    method_b: dict[str, Any] = Field(default_factory=dict)


def _merge_dual_ingest(
    method_a: dict[str, object],
    method_b: dict[str, object],
) -> dict[str, object]:
    """Combine Method A + Method B summaries into one backward-compatible envelope."""
    requested = list(method_a.get("requested") or method_b.get("requested") or [])
    indexed_a = set(method_a.get("indexed") or [])
    indexed_b = set(method_b.get("indexed") or [])
    skipped_a = set(method_a.get("skipped_already_indexed") or [])
    skipped_b = set(method_b.get("skipped_already_indexed") or [])
    return {
        "strategy": "dual_ab",
        "requested": requested,
        # Newly indexed in either collection this run.
        "indexed": sorted(indexed_a | indexed_b),
        # Already present in both collections (nothing to do for either method).
        "skipped_already_indexed": sorted(skipped_a & skipped_b),
        "papers_loaded": max(
            int(method_a.get("papers_loaded") or 0),
            int(method_b.get("papers_loaded") or 0),
        ),
        # Top-level Method A fields kept for AgentIngestResult compatibility.
        "total_sections": method_a.get("total_sections", 0),
        "total_chunks": method_a.get("total_chunks", 0),
        "vector_size": method_a.get("vector_size") or method_b.get("vector_size") or 0,
        "method_a": method_a,
        "method_b": method_b,
    }


@app.post("/ingest", response_model=IngestResponse)
def ingest(request: IngestRequest | None = None) -> dict[str, object]:
    """
    Dual ingestion: Method A (section chunks) then Method B (sentence-window).

    Idempotent per collection — already-indexed papers are skipped unless force=true.
    First run is slower (~2–3× Method A alone) because B embeds many more sentences.

    Input body (optional):
        {"arxiv_ids": ["2004.04906", "2005.11401"], "force": false}
    Output:
        {"strategy": "dual_ab", "requested": [...], "indexed": [...],
         "skipped_already_indexed": [...], "papers_loaded": ...,
         "total_sections": ..., "total_chunks": ..., "vector_size": ...,
         "method_a": {...}, "method_b": {...}}
    """
    arxiv_ids = DEFAULT_ARXIV_IDS
    force = False
    if request:
        if request.arxiv_ids:
            arxiv_ids = request.arxiv_ids
        force = request.force
    method_a = ingest_arxiv_ids(arxiv_ids, force=force)
    try:
        method_b = ingest_arxiv_ids_sentence_window(arxiv_ids, force=force)
    except Exception as exc:
        # Method A already persisted to Qdrant — surface its real results
        # instead of a 500 that hides completed work and forces the caller
        # into a retry loop that only re-runs the (still-broken) Method B.
        method_b = {
            "error": str(exc),
            "requested": arxiv_ids,
            "indexed": [],
            "skipped_already_indexed": [],
        }
    return _merge_dual_ingest(method_a, method_b)


class PaperRecord(BaseModel):
    arxiv_id: str
    title: str


class PapersResponse(BaseModel):
    paper_count: int
    arxiv_ids: list[str]
    papers: list[PaperRecord]


@app.get("/papers", response_model=PapersResponse)
def list_papers() -> PapersResponse:
    """
    Indexed corpus snapshot for UI status (e.g. "3 papers indexed").

    Read-only — no LLM. Uses the Method A `papers` collection.
    """
    papers = list_indexed_papers()
    arxiv_ids = [paper["arxiv_id"] for paper in papers]
    return PapersResponse(
        paper_count=len(papers),
        arxiv_ids=arxiv_ids,
        papers=[PaperRecord(arxiv_id=p["arxiv_id"], title=p["title"]) for p in papers],
    )


class AskRequest(BaseModel):
    query: str = Field(min_length=1, description="User question")
    k: int = Field(default=5, ge=1, le=20, description="Number of retrieved chunks")
    arxiv_id: str | None = Field(
        default=None,
        description="Optional filter to restrict retrieval to one paper",
    )


class CorpusPaper(BaseModel):
    """One row of the corpus: arXiv metadata merged with real indexed status."""

    arxiv_id: str
    title: str
    abstract: str
    authors: list[str]
    published: str
    indexed: bool


class CorpusResponse(BaseModel):
    papers: list[CorpusPaper]


@app.get("/corpus", response_model=CorpusResponse)
def corpus() -> CorpusResponse:
    """
    The seed corpus UNION whatever is actually indexed in Qdrant, each row
    carrying arXiv metadata (title/abstract/authors/published) plus real
    indexed status.

    DEFAULT_ARXIV_IDS (app/settings.py) is the seed-corpus policy; Qdrant
    (list_indexed_arxiv_ids) is the source of truth for what is indexed. A
    paper ingested on demand, outside the seed list, shows up automatically
    as an extra row once it lands in Qdrant.

    Graceful degradation: if the arXiv metadata fetch fails outright, this
    still returns 200 with every row present and real indexed status — only
    the metadata fields (title/abstract/authors/published) come back empty.
    A flaky arXiv response should never break the sidebar or ingest page.

    This is the same fetch_metadata() seam the future on-demand-ingestion
    flow (pick/paste an id -> preview metadata -> ingest) will reuse.
    """
    indexed_ids = list_indexed_arxiv_ids()
    all_ids = sorted(set(DEFAULT_ARXIV_IDS) | set(indexed_ids))
    indexed_id_set = set(indexed_ids)

    metadata_by_id = fetch_metadata(all_ids)

    papers: list[CorpusPaper] = []
    for arxiv_id in all_ids:
        metadata = metadata_by_id.get(arxiv_id)
        if metadata is None:
            papers.append(
                CorpusPaper(
                    arxiv_id=arxiv_id,
                    title="",
                    abstract="",
                    authors=[],
                    published="",
                    indexed=arxiv_id in indexed_id_set,
                )
            )
        else:
            papers.append(
                CorpusPaper(
                    arxiv_id=metadata.arxiv_id,
                    title=metadata.title,
                    abstract=metadata.abstract,
                    authors=metadata.authors,
                    published=metadata.published,
                    indexed=arxiv_id in indexed_id_set,
                )
            )

    return CorpusResponse(papers=papers)


@app.post("/ask", response_model=AskResult)
def ask(request: AskRequest) -> AskResult:
    """
    Agentic ask endpoint — routes through the Deep Agent graph
    (agentic_rag.invoke.ask_via_graph) instead of the linear pipeline.

    The greeting gate (Gate 1) lives inside ask_via_graph, so this route
    does not need its own greeting branch.

    Example request:
        {"query":"What problem does this paper solve?","k":5,"arxiv_id":"2004.04906"}

    If the graph finishes without producing a valid answer_corpus_question
    tool result, ask_via_graph raises AgentSkippedRagError. We do NOT fall
    back to the linear pipeline in that case — we fail loudly with a 502 so
    a misbehaving agent is visible instead of silently masked.

    If the `papers` collection has never been ingested, this route checks
    for that BEFORE invoking the graph at all (issue #86 follow-up) and
    raises EmptyCorpusError itself — a distinct 409 signal ("ingest first").
    This check is deterministic: it no longer depends on the graph's LLM
    deciding to call the RAG tool (which also raises EmptyCorpusError, deep
    in search_chunks, for the /ask/sentence-window path). Without the
    pre-flight check, an LLM that never called the tool would fall through
    to the 502 "agent misbehaved" branch below instead of the correct 409.
    """
    try:
        if corpus_is_empty():
            raise EmptyCorpusError("Collection papers has no ingested papers.")
        return ask_via_graph(request.query, k=request.k, arxiv_id=request.arxiv_id)
    except EmptyCorpusError:
        raise HTTPException(
            status_code=409,
            detail="No papers are ingested yet. Ingest the corpus before asking questions.",
        )
    except AgentSkippedRagError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Agent did not answer via the corpus RAG tool: {error}",
        )


@app.post("/ingest/sentence-window", response_model=IngestResponse)
def ingest_sentence_window(request: IngestRequest | None = None) -> dict[str, object]:
    """
    Method B ingestion: sentence-level indexing with expanded window context.

    Example request:
        {"arxiv_ids": ["2004.04906"], "force": false}
    """
    arxiv_ids = DEFAULT_ARXIV_IDS
    force = False
    if request:
        if request.arxiv_ids:
            arxiv_ids = request.arxiv_ids
        force = request.force
    return ingest_arxiv_ids_sentence_window(arxiv_ids, force=force)


@app.post("/ask/sentence-window", response_model=AskResult)
def ask_sentence_window(request: AskRequest) -> AskResult:
    """Method B ask endpoint (sentence-window retrieval)."""
    if classify_intent(request.query) is Intent.GREETING:
        return AskResult(
            answer=(
                "Hello! I'm your research paper assistant. "
                "I can answer questions about the papers in your library, "
                "with citations to the exact sections. "
                
            ),
            sources=[],
        )
    return answer_question_sentence_window(
        query=request.query,
        k=request.k,
        arxiv_id=request.arxiv_id,
    )


class RetrievalPeekRequest(BaseModel):
    query: str = Field(min_length=1, description="Question to score (retrieval only, no LLM)")
    k: int = Field(default=5, ge=1, le=20, description="Number of chunks to retrieve")
    method: str = Field(
        default="sentence-window",
        description="Retrieval backend: 'section' (Method A) or 'sentence-window' (Method B)",
    )
    arxiv_id: str | None = Field(
        default=None,
        description="Optional filter to restrict retrieval to one paper",
    )


@app.post("/debug/retrieval-score", response_model=RetrievalPeekResult)
def debug_retrieval_score(request: RetrievalPeekRequest) -> RetrievalPeekResult:
    """
    Return raw retrieval scores **before** gates or LLM — for threshold tuning.

    Example:
        {"query": "best pizza near me", "k": 5, "method": "sentence-window"}
    """
    if request.method not in ("section", "sentence-window"):
        raise HTTPException(
            status_code=400,
            detail="method must be 'section' or 'sentence-window'",
        )
    return peek_retrieval_score(
        query=request.query,
        k=request.k,
        method=request.method,
        arxiv_id=request.arxiv_id,
    )


class CompareEvalRequest(BaseModel):
    arxiv_id: str = Field(default="2004.04906", min_length=1)
    k: int = Field(default=5, ge=1, le=20)
    question_ids: list[str] | None = Field(
        default=None,
        description="Optional subset such as ['Q1','Q2']; defaults to Q1-Q10",
    )
    max_questions: int = Field(default=10, ge=1, le=20)
    cost_per_1k_tokens_usd: float = Field(
        default=0.0,
        description="Token cost for display; 0 for local Ollama",
    )


@app.post("/evaluate/compare", response_model=CompareEvalResult)
def evaluate_compare(request: CompareEvalRequest) -> CompareEvalResult:
    """
    Run Method A (Naive RAG) vs Method B (Sentence-window) on the same questions.

    Returns a leaderboard with avg latency, total tokens, and LLM-judge scores:
    groundedness, context relevance, answer relevance (0-1 scale).
    """
    questions = load_eval_questions(
        question_ids=request.question_ids,
        max_questions=request.max_questions,
    )
    if not questions:
        raise HTTPException(status_code=400, detail="No evaluation questions found.")
    return run_method_comparison(
        questions=questions,
        arxiv_id=request.arxiv_id,
        k=request.k,
        cost_per_1k_tokens_usd=request.cost_per_1k_tokens_usd,
    )


class SummaryRequest(BaseModel):
    arxiv_id: str = Field(min_length=1, description="arXiv ID of an already-ingested paper")
    k: int = Field(default=4, ge=1, le=20, description="Chunks retrieved per summary field")
    force_refresh: bool = Field(
        default=False,
        description="Recompute and overwrite the stored summary",
    )


@app.post("/summary", response_model=PaperSummary)
def summary(request: SummaryRequest) -> PaperSummary:
    """
    Structured 5-field summary for one ingested paper (served from the store on repeat).

    Example request:
        {"arxiv_id": "2004.04906", "k": 4, "force_refresh": false}

    Returns datasets_used, baselines_compared, main_result, method_summary,
    limitations - each grounded and cited, plus `cached` (true if served from the
    store). 404 if the paper is not indexed.
    """
    result = summarize_paper(
        arxiv_id=request.arxiv_id,
        k=request.k,
        force_refresh=request.force_refresh,
    )
    if result is None:
        raise HTTPException(
            status_code=404,
            detail=f"arxiv_id {request.arxiv_id} is not indexed. Ingest it first.",
        )
    record_cache(hit=result.cached)
    return result


@app.get("/analytics/corpus", response_model=CorpusAnalytics)
def analytics_corpus() -> CorpusAnalytics:
    """
    Corpus-level insights: indexed paper count, summaries stored, and which
    datasets/baselines appear in multiple papers (no LLM calls).
    """
    return build_corpus_analytics()


class AnalyticsUsageResponse(BaseModel):
    """
    Admin/ops metrics envelope. Each block has a dynamic interior (per-endpoint
    request stats keyed by path, a variable list of GPUs, availability fallbacks),
    so the interiors stay as loose dicts while the three top-level keys are typed.
    """

    requests: dict[str, Any] = Field(default_factory=dict)
    system: dict[str, Any] = Field(default_factory=dict)
    gpu: dict[str, Any] = Field(default_factory=dict)


@app.get("/analytics/usage", response_model=AnalyticsUsageResponse)
def analytics_usage() -> dict:
    """
    Admin/ops view: request metrics (counts, latency p50/p95, cache-hit rate) plus a
    live snapshot of host CPU/RAM and GPU utilization/memory.

    Note: request metrics are cumulative since server start (in-memory, reset on restart).
    GPU/system blocks report {"available": false, ...} if psutil/nvidia-smi are absent.
    """
    return {
        "requests": snapshot(),
        "system": get_system_metrics(),
        "gpu": get_gpu_metrics(),
    }
