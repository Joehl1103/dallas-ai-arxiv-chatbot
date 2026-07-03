# Dallas AI ArXiv Chatbot

A RAG chatbot over a seeded ArXiv corpus. The repo is split into two
independent packages plus a repo-level integration suite:

| Path                | What it is                                              |
| ------------------- | ------------------------------------------------------- |
| `frontend/`         | Vite + React + TypeScript chat UI (see its README)      |
| `backend/`          | Express server exposing `POST /api/chat` (see its README) |
| `test/integration/` | Cross-service tests that run the real backend over HTTP |

## Running the app locally

Start the backend and frontend in separate terminals:

```bash
# Terminal 1 — backend on http://localhost:3001
cd backend && npm install && npm run dev

# Terminal 2 — frontend on http://localhost:5173
cd frontend && npm install && npm run dev
```

The frontend reads `VITE_API_URL` (default `http://localhost:3001`) and posts
to `POST /api/chat`. See `frontend/.env.example`.

## Tests

The project follows a three-layer test pyramid:

| Layer           | Where                                    | Boundary                                             | How to run                           |
| --------------- | ---------------------------------------- | ---------------------------------------------------- | ------------------------------------ |
| **Unit**        | `frontend/src/**`, `backend/src/**`      | one function, I/O mocked                             | `cd frontend && npm test` / `cd backend && npm test` |
| **Integration** | `test/integration/`                      | whole workflow via the real backend, HTTP over a socket | `npm run test:integration` (repo root) |

The integration suite spawns the real Express backend as a subprocess (on a
configurable `PORT`) and asserts `POST /api/chat` returns the agreed shape
(`{ answer, sources, usage, trace_id }`) and that the CORS preflight succeeds.
It uses no live credentials and no external network — the backend's built-in
mock is the only data source.

```bash
# From the repo root:
npm install
npm run test:integration
```
# ArXivRAG

A local-first RAG backend for question-answering over arXiv papers, with **built-in A/B evaluation of retrieval strategies**. Runs entirely on your machine: Ollama for LLM + embeddings, embedded Qdrant for vectors — no API keys, no cloud, no cost.

## What it does

- **Ingest** arXiv papers by ID — parses ar5iv HTML for clean section structure, falls back to PDF extraction
- **Ask** grounded questions and get answers with numbered citations `[1]` back to specific paper sections
- **Compare retrieval methods** head-to-head: naive fixed-size chunking (Method A) vs sentence-window retrieval (Method B), scored by an LLM judge on groundedness, context relevance, and answer relevance
- **Summarize** papers into a structured 5-field summary (datasets, baselines, main result, method, limitations), cached in SQLite

## Architecture

```
                       ┌─────────────────────────────────┐
 arXiv ID ──► /ingest ─┤ ar5iv HTML parser (PDF fallback)│
                       │ section-aware chunking          │
                       │ Method A: 1200-char windows     │
                       │ Method B: sentence-window       │
                       │ Ollama embeddings (nomic-embed) │──► Qdrant (embedded)
                       └─────────────────────────────────┘
                       ┌─────────────────────────────────┐
 question ──► /ask ────┤ embed query ► top-k retrieval   │
                       │ grounded prompt w/ numbered ctx │──► answer + citations
                       │ Ollama LLM (qwen2.5:7b)         │
                       └─────────────────────────────────┘
                       ┌─────────────────────────────────┐
 /evaluate/compare ────┤ run Q1–Q10 through A and B      │
                       │ LLM judge: groundedness,        │──► leaderboard
                       │ context + answer relevance      │
                       └─────────────────────────────────┘
```

Provider-pluggable by design: `app/providers/` defines `LLMProvider` / `EmbeddingProvider` interfaces with Ollama as the default implementation, so a cloud provider is an adapter + env change, not a rewrite.

## API (core loop)

| Endpoint | What it does |
|---|---|
| `GET /health` | Status + active model config |
| `POST /ingest` | Index papers (Method A) — idempotent, `force` to re-index |
| `POST /ask` | Grounded Q&A with citations, optional per-paper filter |
| `POST /ingest/sentence-window` | Index papers (Method B) |
| `POST /ask/sentence-window` | Q&A over Method B index |
| `POST /evaluate/compare` | A vs B leaderboard: judge scores, latency, tokens |
| `POST /summary` | Structured per-paper summary (cached) |
| `GET /analytics/usage` | Ops: request latency p50/p95, cache hits, CPU/GPU |

Interactive docs at `http://localhost:8000/docs` once running.

## Quickstart

Requires Python 3.11+ and [Ollama](https://ollama.com).

```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\Activate.ps1   |   Unix: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

ollama pull qwen2.5:7b
ollama pull nomic-embed-text

uvicorn app.main:app --reload --port 8000
```

Then ingest and ask:

```bash
curl -X POST localhost:8000/ingest -H "Content-Type: application/json" \
  -d '{"arxiv_ids": ["2004.04906"]}'

curl -X POST localhost:8000/ask -H "Content-Type: application/json" \
  -d '{"query": "What problem does DPR solve?", "k": 5, "arxiv_id": "2004.04906"}'
```

Optional Streamlit test UI: `streamlit run streamlit_app.py` (from `backend/`).

## Evaluation

The eval harness (`app/evaluation/`) runs a fixed question set (Q1–Q10, spanning simple lookups to synthesis questions) through both retrieval methods against the same paper, then scores each answer with an LLM judge on a 0–1 scale:

- **Groundedness** — is every claim supported by the retrieved context?
- **Context relevance** — did retrieval surface what the question needs?
- **Answer relevance** — does the answer address the question?

Reproduce with:

```bash
curl -X POST localhost:8000/evaluate/compare -H "Content-Type: application/json" \
  -d '{"arxiv_id": "2004.04906", "k": 5}'
```

A parallel **human evaluation protocol** (scoring sheet, gold evidence hints, beginner guide) lives in `ProjectPlan/` for validating judge scores against human judgment.

## Current scope & roadmap

This repo is intentionally a deep, evaluated core loop rather than a broad feature set. Built: ingestion, two retrieval methods, grounded Q&A, A/B eval harness, summaries, ops metrics. Planned next: intent routing (single-paper QA / cross-paper compare / summary), hybrid retrieval + reranking, retrieval-level metrics (recall@k against gold labels), streaming responses, and test coverage. Exploratory modules (corpus analytics, paper correlation) are parked outside the core.
