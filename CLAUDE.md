# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A RAG chatbot over a seeded ArXiv corpus, split into three independent packages plus a repo-level integration suite:

- `app-frontend/` — Vite + React 19 + TypeScript chat UI (Tailwind v4, shadcn, Geist font)
- `app-backend/` — Express 5 + TypeScript orchestrator on port 3001
- `agent-service/` — **Python** FastAPI RAG engine on port 8000 (ingestion, embedded Qdrant, Ollama LLM/embeddings). `POST /ask` is agentic: a Deep Agent graph (`agentic_rag/`) decides when to call the corpus RAG tool, rather than the pipeline being called directly.
- `test/integration/` — cross-service tests that run the real backend over HTTP
- `test/e2e/` — Playwright tests that drive a real browser against the real frontend + backend (agent faked)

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
make test                # hermetic pytest suite (no Ollama/Qdrant/network)

# Repo root
npm run test:integration # cross-service suite (no Ollama/Qdrant needed)
npm run test:e2e         # Playwright E2E: real browser + real FE/BE, fake agent (Chromium only)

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
- `GET /corpus` (agent) → `GET /api/corpus` (backend, verbatim proxy) → `fetchCorpus()`/`useCorpus` (frontend): each row is `{ arxiv_id, title, abstract, authors, published, indexed }` — the seed corpus (`DEFAULT_ARXIV_IDS` in `agent-service/app/settings.py`) UNIONed with whatever is actually indexed in Qdrant, enriched with real arXiv metadata (`agent-service/app/arxiv_metadata.py`, an in-process cache over the arXiv Atom API, separate from the ingestion loader). If the arXiv fetch fails, rows still come back with real `indexed` status and empty metadata fields — never a 502. The frontend holds no bare id list; the reference sidebar (status dot + expandable abstract) and the ingest page both render from `useCorpus`.
- The agent also exposes `/ingest`, `/summary`, `/evaluate/compare`, `/analytics/usage`, and parallel `*/sentence-window` variants of ask/ingest (an alternate chunking strategy kept side-by-side for comparison).

### Dependency injection pattern (both Node packages)

`server.ts` exports `createApp(deps)` which builds the Express app without listening; `index.ts` composes real deps and calls `listen()`. Tests import `createApp` with injected fakes (`AgentClient`, `ExchangeStore`) — no mocking library. Preserve this split when adding routes.

### Frontend structure

Routes: `/` is the home landing page (`HomePage`, hero + CTAs + tech-stack summary + footer credit), `/chat` is `ChatPage`, `/ingest` is `IngestPage`; unknown paths redirect to `/`. `ChatPage` (in `src/components/chat-page/`) → `useChat` hook (message state, optimistic updates, pending placeholder patched in place, error/Retry state) → `lib/api.ts` (the only fetch call site). Page components live in per-page folders (`home-page/`, `chat-page/`, `ingest-page/`) with an `index.tsx` plus sub-components. `lib/types.ts` mirrors the backend contract.

### Agent service structure (`agent-service/`)

`app/main.py` (routes + metrics middleware) → `app/agents/` (qa, summarizer, retrievers), `app/ingest/` (arxiv loader → section splitter → pipeline), `app/providers/` (Ollama behind a factory), `app/vectorstore.py` (Qdrant), `app/settings.py` (pydantic-settings from `.env`).

`agentic_rag/` sits in front of `app/agents/qa.py` for `POST /ask`: `agent.py` assembles the Deep Agent graph (`deepagents.create_deep_agent`), `tools/corpus_qa.py` wraps `app/agents/qa.answer_question` as a `@tool`, and `invoke.py` (`ask_via_graph`) adapts a graph run back into the `AskResult` shape, owns the greeting gate, and raises `AgentSkippedRagError` (→ HTTP 502 in `main.py`) if the graph never calls the RAG tool.

### Test layers

- **Unit/package tests**: colocated `*.test.ts(x)` next to source; frontend uses Testing Library + jsdom, backend uses supertest against `createApp` with fakes.
- **Integration** (`test/integration/`): spawns the real backend as a subprocess (`helpers/backend.ts`) pointed at an in-process fake agent (`helpers/fake-agent.ts`), asserts the HTTP contract. No live credentials or network.
- **E2E** (`test/e2e/`, repo root `playwright.config.ts`, Chromium only): drives a real browser against the real frontend (`vite build` + `vite preview`) and real backend subprocess, with only the agent service faked. The fake agent is the same `test/integration/helpers/fake-agent.ts`, opted into a **stateful** mode (`startFakeAgent({ stateful: true, seedIndexed: false, port })`) that tracks real ingested/not-ingested state so specs can drive a genuine empty → ingest → populated journey — the default (no options) stays the old canned/stateless behavior the integration suite relies on. Playwright's `webServer` array boots the fake agent (`test/e2e/helpers/serve-fake-agent.ts`, fixed port 8100), then the backend (fixed port 3101, `AGENT_SERVICE_URL` → the fake), then builds and previews the frontend with `VITE_API_URL` baked in at build time (fixed port 4173) — `import.meta.env.VITE_API_URL` is resolved at `vite build` time, so the URL must be set before the build step, not just before `vite preview`. Run via `npm run test:e2e` from the repo root.
- The agent service has a hermetic pytest suite under `agent-service/tests/` (`make test` or `pytest` from `agent-service/`) — no Ollama/Qdrant/network, FastAPI's `TestClient` with monkeypatched boundaries. `agent-service/scripts/test_*.py` are separate manual smoke scripts, not part of that suite.

## CI / code review

CodeRabbit reviews PRs automatically but is capped on the free tier (4 PRs/hour). When it hits that limit, a repo collaborator can comment `@nous full review` on the PR to trigger `.github/workflows/nous-review-fallback.yml` — a manual fallback that runs `alibaba/open-code-review` against the diff using the Nous Research API (`z-ai/glm-5.2`). Requires the `NOUS_API_KEY` repo secret; restricted to comments from repo owners/members/collaborators.

## Docs

`docs/reference/` holds the original two-sided architecture and design bundle; `docs/superpowers/` holds the frontend spec/plan. `app-frontend/DESIGN.md` records the visual design decisions.

## Projects and Tasks

Work is tracked in GitHub issues (`gh issue list`). Current open threads include token streaming (#22), Prisma persistence for the ExchangeStore (#16), the stub login flow (#26/#28), and the Qdrant retrieval-scope decision (#27). Check open issues before starting new work.
