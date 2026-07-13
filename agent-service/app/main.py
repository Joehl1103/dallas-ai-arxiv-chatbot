import time

from pydantic import BaseModel, Field
from fastapi import FastAPI, HTTPException, Request

from agentic_rag.invoke import AgentSkippedRagError, AskCancelledError, ask_via_graph
from app.agents.qa import AskResult, answer_question_sentence_window
from app.agents.retrieval_debug import RetrievalPeekResult, peek_retrieval_score
from app.agents.summarizer import PaperSummary, summarize_paper
from app.evaluation.compare import CompareEvalResult, run_method_comparison
from app.evaluation.questions import load_eval_questions
from app.ingest.pipeline import ingest_arxiv_ids
from app.ingest.pipeline_sentence_window import ingest_arxiv_ids_sentence_window
from app.analytics import CorpusAnalytics, build_corpus_analytics
from app.metrics import record_cache, record_request, snapshot
from app.settings import get_settings
from app.system_metrics import get_gpu_metrics, get_system_metrics
from app.agents.gate import Intent, classify_intent
from app.vectorstore import list_indexed_papers

app = FastAPI(title="ArXivRAG Backend")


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
DEFAULT_ARXIV_IDS = [
    "2004.04906",
    "2002.08909",
    "2005.11401",
    "2007.01282",
    "2310.11511",
]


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


@app.post("/ingest")
def ingest(request: IngestRequest | None = None) -> dict[str, object]:
    """
    Method A ingestion endpoint (idempotent: already-indexed papers are skipped).

    Input body (optional):
        {"arxiv_ids": ["2004.04906", "2005.11401"], "force": false}
    Output:
        {"requested": [...], "indexed": [...], "skipped_already_indexed": [...],
         "papers_loaded": ..., "total_sections": ..., "total_chunks": ..., "vector_size": ...}
    """
    arxiv_ids = DEFAULT_ARXIV_IDS
    force = False
    if request:
        if request.arxiv_ids:
            arxiv_ids = request.arxiv_ids
        force = request.force
    return ingest_arxiv_ids(arxiv_ids, force=force)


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


@app.post("/ask", response_model=AskResult)
async def ask(request: AskRequest, http_request: Request) -> AskResult:
    """
    Agentic ask endpoint — routes through the Deep Agent graph
    (agentic_rag.invoke.ask_via_graph) instead of the linear pipeline.

    Async (not sync `def`) so that a client disconnect can actually
    interrupt the graph run (#50, "stop button"): ask_via_graph runs
    graph.ainvoke() as a cancellable asyncio task and polls
    `http_request.is_disconnected()` while it waits. `http_request` is
    injected by FastAPI purely to make that poll possible — it plays no
    other role in this route.

    The greeting gate (Gate 1) lives inside ask_via_graph, so this route
    does not need its own greeting branch.

    Example request:
        {"query":"What problem does this paper solve?","k":5,"arxiv_id":"2004.04906"}

    If the graph finishes without producing a valid answer_corpus_question
    tool result, ask_via_graph raises AgentSkippedRagError. We do NOT fall
    back to the linear pipeline in that case — we fail loudly with a 502 so
    a misbehaving agent is visible instead of silently masked.

    If the client disconnects before the graph finishes, ask_via_graph
    raises AskCancelledError, which we map to 499 (Client Closed Request) —
    distinct from the 502 above, so logs/metrics can tell "user stopped"
    apart from "agent failed". The client is already gone by the time this
    fires, so the response body is never read by anyone.
    """
    try:
        return await ask_via_graph(
            request.query, k=request.k, arxiv_id=request.arxiv_id, http_request=http_request
        )
    except AgentSkippedRagError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Agent did not answer via the corpus RAG tool: {error}",
        ) from error
    except AskCancelledError as error:
        raise HTTPException(status_code=499, detail=str(error)) from error


@app.post("/ingest/sentence-window")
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


@app.get("/analytics/usage")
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
