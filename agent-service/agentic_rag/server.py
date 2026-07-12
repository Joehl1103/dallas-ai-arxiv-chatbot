"""
Standalone FastAPI service for the agentic RAG experiment.

Does NOT modify app/main.py. Run on port 8001 alongside the production agent (8000).

From agent-service/:
  .venv\\Scripts\\python.exe -m agentic_rag
  .venv\\Scripts\\python.exe -m uvicorn agentic_rag.server:app --host 0.0.0.0 --port 8001 --reload
"""

from __future__ import annotations

from pydantic import BaseModel, Field
from fastapi import FastAPI

from app.agents.qa import AskResult
from app.settings import get_settings
from app.vectorstore import list_indexed_papers
from agentic_rag.invoke import ask_via_graph

app = FastAPI(
    title="ArXivRAG Agentic (standalone)",
    description="Deep Agent experiment — separate from production POST /ask on port 8000.",
)


@app.get("/health")
def health() -> dict[str, str]:
    settings = get_settings()
    return {
        "status": "ok",
        "mode": "agentic_rag",
        "llm_model": settings.llm_model,
        "embed_model": settings.embed_model,
    }


class AskRequest(BaseModel):
    query: str = Field(min_length=1)
    k: int = Field(default=5, ge=1, le=20)
    arxiv_id: str | None = None


class PaperRecord(BaseModel):
    arxiv_id: str
    title: str


class PapersResponse(BaseModel):
    paper_count: int
    arxiv_ids: list[str]
    papers: list[PaperRecord]


@app.post("/ask", response_model=AskResult)
def ask(request: AskRequest) -> AskResult:
    """Same response shape as production agent-service POST /ask."""
    return ask_via_graph(
        request.query,
        k=request.k,
        arxiv_id=request.arxiv_id,
    )


@app.get("/papers", response_model=PapersResponse)
def list_papers() -> PapersResponse:
    papers = list_indexed_papers()
    arxiv_ids = [p["arxiv_id"] for p in papers]
    return PapersResponse(
        paper_count=len(papers),
        arxiv_ids=arxiv_ids,
        papers=[PaperRecord(arxiv_id=p["arxiv_id"], title=p["title"]) for p in papers],
    )
