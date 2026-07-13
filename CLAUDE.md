# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A RAG chatbot over a seeded ArXiv corpus, split into three independent packages plus a repo-level integration suite:

- `app-frontend/` — Vite + React 19 + TypeScript chat UI (Tailwind v4, shadcn, Geist font)
- `app-backend/` — Express 5 + TypeScript orchestrator on port 3001
- `agent-service/` — **Python** FastAPI RAG engine on port 8000 (ingestion, embedded Qdrant, Ollama LLM/embeddings). `POST /ask` is agentic: a Deep Agent graph (`agentic_rag/`) decides when to call the corpus RAG tool, rather than the pipeline being called directly.
- `test/integration/` — cross-service tests that run the real backend over HTTP

## Commands

```bash
# Frontend (cd app-frontend)
npm run dev              # Vite dev server on :5173
npm test                 # Vitest, single run
npm run test:watch
npm run lint             # oxlint
npm run format           # Prettier (semi: true, double quotes, trailing commas)
npm run build            # tsc -b && vite build

# Backend (cd app-backend)
npm run dev              # tsx watch, boots on :3001 (override with PORT)
npm test                 # Vitest + supertest

# Agent service (cd agent-service)
make dev                 # creates venv, copies .env.example → .env, runs uvicorn on :8000
uvicorn app.main:app --reload --port 8000   # if venv already set up

# Repo root
npm run test:integration # cross-service suite (no Ollama/Qdrant needed)

# Run a single test file / test name (any package)
npx vitest run src/hooks/use-chat.test.ts
npx vitest run -t "returns 400"
```

### Running the whole app

Docker Compose is the recommended path, but **Ollama must run natively on the host first** (`ollama serve`; models `qwen2.5:7b` + `nomic-embed-text`) — the agent reaches it via `host.docker.internal`:

```bash
docker compose -f docker-compose.dev.yaml up --build
```

Before the first chat, seed the vector DB once (a few minutes):

```bash
curl -X POST http://localhost:3001/api/ingest -H 'Content-Type: application/json' -d '{}'
```

Without Docker: four terminals — Ollama, agent (uvicorn :8000), backend (:3001), frontend (:5173).

## Architecture

Request flow: browser → frontend (`VITE_API_URL`, default `http://localhost:3001`) → backend `POST /api/chat` → agent `POST /ask` (`AGENT_SERVICE_URL`, default `http://localhost:8000`) → Ollama (LLM + embeddings) + embedded Qdrant (`agent-service/qdrant_data/`, gitignored; a named volume under Compose). Under Compose, server-to-server URLs use service names (`http://agent:8000`), but `VITE_API_URL` stays `localhost` because the browser calls it from the host.

`POST /ask` is served by a Deep Agent graph (`agent-service/agentic_rag/`, invoked via `ask_via_graph`), not by calling the retrieval pipeline directly — the model decides when to call the corpus RAG tool. If the graph finishes without a valid tool result, the agent service returns HTTP 502 rather than silently falling back to the linear pipeline. `POST /ask/sentence-window` still calls the linear pipeline directly (Method B, kept for comparison).

### Contract between services

- Backend → frontend: `{ answer, sources[], usage, trace_id }` (`AskResponse` in each package's `types.ts`). Agent errors become a **502** with an "ingest first" hint for 5xx/network failures.
- Agent → backend: `POST /ask` returns richer citations (`chunk_id`, `score`, `arxiv_id`, …). `app-backend/src/agent-client.ts` is the **single place** that knows the agent's URL, shapes, and failure modes (`AgentServiceError`); route handlers never touch fetch directly. The full agent citation is kept on the stored Exchange; the chat response exposes a trimmed `Source`.
- The agent also exposes `/ingest`, `/summary`, `/evaluate/compare`, `/analytics/usage`, and parallel `*/sentence-window` variants of ask/ingest (an alternate chunking strategy kept side-by-side for comparison).
- **Stop button (#50)**: an end-to-end client disconnect propagates frontend → backend → agent so a cancelled chat actually halts the agent's work instead of burning compute unattended. `useChat` owns an `AbortController` per send; `stop()` aborts it, which the backend's `handleChat` observes via `response.on('close')` (not `request.on('close')` — see `app-backend/src/server.ts` for why) and forwards as an aborted `AbortSignal` into `agentClient.ask(...)`, composed with the existing timeout via `AbortSignal.any([...])`. The agent's `POST /ask` is `async def` and runs the Deep Agent graph as a cancellable `asyncio.Task`, polling `Request.is_disconnected()`; a disconnect cancels the task and the route responds **499** (Client Closed Request) — distinct from the **502** used for `AgentSkippedRagError`. Cancellation is cooperative between LangGraph turns (an in-flight LLM/tool call finishes first) — there is no mid-token kill until streaming (#22) lands. Full design: `docs/superpowers/specs/2026-07-12-stop-button-design.md`.

### Dependency injection pattern (both Node packages)

`server.ts` exports `createApp(deps)` which builds the Express app without listening; `index.ts` composes real deps and calls `listen()`. Tests import `createApp` with injected fakes (`AgentClient`, `ExchangeStore`) — no mocking library. Preserve this split when adding routes.

### Frontend structure

`ChatPage` (in `src/components/chat-page/`) → `useChat` hook (message state, optimistic updates, pending placeholder patched in place, error/Retry state) → `lib/api.ts` (the only fetch call site). Page components live in per-page folders (`chat-page/`, `ingest-page/`) with an `index.tsx` plus sub-components. `lib/types.ts` mirrors the backend contract.

### Agent service structure (`agent-service/`)

`app/main.py` (routes + metrics middleware) → `app/agents/` (qa, summarizer, retrievers), `app/ingest/` (arxiv loader → section splitter → pipeline), `app/providers/` (Ollama behind a factory), `app/vectorstore.py` (Qdrant), `app/settings.py` (pydantic-settings from `.env`).

`agentic_rag/` sits in front of `app/agents/qa.py` for `POST /ask`: `agent.py` assembles the Deep Agent graph (`deepagents.create_deep_agent`), `tools/corpus_qa.py` wraps `app/agents/qa.answer_question` as a `@tool`, and `invoke.py` (`ask_via_graph`) adapts a graph run back into the `AskResult` shape, owns the greeting gate, and raises `AgentSkippedRagError` (→ HTTP 502 in `main.py`) if the graph never calls the RAG tool.

### Test layers

- **Unit/package tests**: colocated `*.test.ts(x)` next to source; frontend uses Testing Library + jsdom, backend uses supertest against `createApp` with fakes.
- **Integration** (`test/integration/`): spawns the real backend as a subprocess (`helpers/backend.ts`) pointed at an in-process fake agent (`helpers/fake-agent.ts`), asserts the HTTP contract. No live credentials or network.
- The Python `agent-service/scripts/test_*.py` are manual smoke scripts, not a pytest suite.

## Docs

`docs/reference/` holds the original two-sided architecture and design bundle; `docs/superpowers/` holds the frontend spec/plan. `app-frontend/DESIGN.md` records the visual design decisions.

## Projects and Tasks

Work is tracked in GitHub issues (`gh issue list`). Current open threads include token streaming (#22), Prisma persistence for the ExchangeStore (#16), the stub login flow (#26/#28), and the Qdrant retrieval-scope decision (#27). Check open issues before starting new work.
