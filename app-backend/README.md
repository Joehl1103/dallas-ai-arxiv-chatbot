# Backend — ArXiv RAG Chatbot

Express + TypeScript backend. **Iteration 2:** the orchestrator between the
frontend and the agent service. `POST /api/chat` forwards the query to the
agent service's `/ask`, records the exchange in an in-memory store, and
returns the contract shape. `POST /api/ingest` is a thin proxy to the agent's
`/ingest` so the vector database can be seeded through the backend.

## Run

The agent service must be running first (default `http://localhost:8000`):

```bash
cd agent-service && uvicorn app.main:app --port 8000
```

Then:

```bash
cd app-backend
npm install
npm run dev      # boots on http://localhost:3001 (override with PORT)
```

## Configuration

| Env var | Default | Purpose |
|---|---|---|
| `PORT` | `3001` | Port the Express server listens on |
| `AGENT_SERVICE_URL` | `http://localhost:8000` | Base URL of the agent service |
| `DATABASE_URL` | `postgresql://app:app@localhost:5432/arxiv_chatbot` | Postgres connection string (Prisma) |

See `.env.example`. Note `npm run dev` (tsx) does not auto-load a `.env`
file — export the variables in your shell.

## Persistence

Chat data (users, sessions, exchanges, citations), the paper catalog, and
per-user ingestion records live in Postgres, managed through
[Prisma](https://www.prisma.io/). The schema is defined in
`prisma/schema.prisma` and mirrors the DDL in
`docs/superpowers/specs/2026-07-07-postgres-schema-design.md`.

```bash
# Start Postgres (from the repo root):
docker compose -f docker-compose.dev.yaml up -d postgres

# Apply migrations (from app-backend/):
DATABASE_URL=postgresql://app:app@localhost:5432/arxiv_chatbot npx prisma migrate dev
```

Stage A (this issue) added the schema and initial migration. Stage B added
`src/exchange-store-prisma.ts` (`createPrismaExchangeStore`), a Postgres-backed
implementation of `ExchangeStore` — but the Express routes still use the
in-memory store. Wiring `index.ts` to pick the Prisma store when
`DATABASE_URL` is set is tracked as a later stage of issue #16.

## Test

```bash
npm test         # Vitest unit tests (fake agent client, supertest against the app)
```

## Endpoints

| Method | Path | Behavior |
|---|---|---|
| GET | `/health` | `{ "status": "ok" }` |
| POST | `/api/chat` | body `{ query, history?, user_id? }` → calls the agent's `/ask`, stores an `Exchange`, returns `{ answer, sources, usage, trace_id }`. `trace_id` is the stored exchange's id. `history` is accepted but not yet forwarded; `usage` is zeroed until the agent reports token accounting. |
| POST | `/api/ingest` | body `{ arxiv_ids?, force? }` (or empty) → proxies the agent's `/ingest` and echoes its pipeline summary. Empty body ingests the agent's default paper set. |

Bootstrap flow: papers must be ingested before `/api/chat` can answer —
`curl -X POST localhost:3001/api/ingest -H 'Content-Type: application/json' -d '{}'`
once, then chat. If the agent call fails, the backend answers
`502 { error, hint? }`; a 5xx/network failure includes the hint to ingest
first.

## Architecture notes

- `src/agent-client.ts` — typed HTTP client for the agent service; all
  failures surface as `AgentServiceError`.
- `src/exchange-store.ts` — an `Exchange` is one Q&A round trip, stored
  behind an async `ExchangeStore` interface. `createInMemoryExchangeStore`
  is the default (Map-backed, lost on restart).
- `src/exchange-store-prisma.ts` — `createPrismaExchangeStore`, the
  Postgres-backed `ExchangeStore` implementation. Not yet wired into
  `index.ts` (issue #16, later stage).
- `src/server.ts` — `createApp({ agentClient, exchangeStore })`; tests inject
  fakes, `src/index.ts` composes the real dependencies.

## Deferred

Swapping the in-memory `ExchangeStore` for the Prisma-backed one (issue #16,
later stages), auth / identity, forwarding chat `history` to the agent, real
usage accounting, manual PDF/HTML ingestion payloads. See
`docs/superpowers/specs/2026-06-30-backend-vertical-slice-design.md` and
`docs/superpowers/specs/2026-07-07-postgres-schema-design.md`.
