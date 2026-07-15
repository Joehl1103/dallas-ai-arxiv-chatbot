# Backend — ArXiv RAG Chatbot

Express + TypeScript backend. **Iteration 2:** the orchestrator between the
frontend and the agent service. `POST /api/chat` forwards the query to the
agent service's `/ask`, records the exchange, and returns the contract shape.
`POST /api/ingest` is a thin proxy to the agent's `/ingest` so the vector
database can be seeded through the backend.

The exchange is recorded in Postgres (via Prisma) when `DATABASE_URL` is set,
or in an in-memory store (lost on restart) otherwise — see Persistence below.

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

| Env var             | Default                 | Purpose                                                          |
| ------------------- | ----------------------- | ---------------------------------------------------------------- |
| `PORT`              | `3001`                  | Port the Express server listens on                               |
| `AGENT_SERVICE_URL` | `http://localhost:8000` | Base URL of the agent service                                    |
| `DATABASE_URL`      | unset (in-memory store) | Set to a Postgres connection string to enable Prisma persistence |

See `.env.example`. Note `npm run dev` (tsx) does not auto-load a `.env`
file — export the variables in your shell.

## Persistence

Chat data (users, sessions, exchanges, citations) and the paper catalog live
in Postgres, managed through [Prisma](https://www.prisma.io/), when
`DATABASE_URL` is set. The schema is defined in `prisma/schema.prisma` and
mirrors the DDL in `docs/superpowers/specs/2026-07-07-postgres-schema-design.md`.
The schema also has a `user_papers` join table for per-user ingestion
records, but the store doesn't populate it yet — `POST /api/ingest` only
seeds the shared vector database, not a per-user record.

`src/index.ts` picks the exchange store at startup: if `DATABASE_URL` is set
it constructs a `PrismaClient` and uses `createPrismaExchangeStore`; if not,
it falls back to the in-memory store so `npm run dev` still works without
Docker/Postgres running. The startup log states which one is active
("Exchange store: Postgres (Prisma)" or "Exchange store: in-memory").

```bash
# Start Postgres (from the repo root):
docker compose -f docker-compose.dev.yaml up -d postgres

# Apply migrations (from app-backend/) — safe to re-run, reports "No
# pending migrations" once the schema is already current:
DATABASE_URL=postgresql://app:app@localhost:5432/arxiv_chatbot npx prisma migrate deploy

# Then run the backend with DATABASE_URL set so it picks the Postgres store:
DATABASE_URL=postgresql://app:app@localhost:5432/arxiv_chatbot npm run dev
```

Under `docker-compose.dev.yaml`, the `backend` service already has
`DATABASE_URL` set to the in-network Postgres host, so `docker compose up`
uses the Postgres store automatically — migrations still need to be applied
once against the exposed `localhost:5432` port as shown above (the compose
file does not run them for you).

Stage A added the schema and initial migration. Stage B added
`src/exchange-store-prisma.ts` (`createPrismaExchangeStore`), the
Postgres-backed `ExchangeStore` implementation. Stage C (this stage) wired it
into `src/index.ts`.

## Test

```bash
npm test         # Vitest unit tests (fake agent client, supertest against the app)
```

## Endpoints

| Method | Path          | Behavior                                                                                                                                                                                                                                                                                |
| ------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health`     | `{ "status": "ok" }`                                                                                                                                                                                                                                                                    |
| POST   | `/api/chat`   | body `{ query, history?, user_id? }` → calls the agent's `/ask`, stores an `Exchange`, returns `{ answer, sources, usage, trace_id }`. `trace_id` is the stored exchange's id. `history` is accepted but not yet forwarded; `usage` is zeroed until the agent reports token accounting. |
| POST   | `/api/ingest` | body `{ arxiv_ids?, force? }` (or empty) → proxies the agent's `/ingest` and echoes its pipeline summary. Empty body ingests the agent's default paper set.                                                                                                                             |
| GET    | `/api/corpus` | proxies the agent's `/corpus` and echoes its rows verbatim: `{ papers: [{ arxiv_id, title, abstract, authors, published, indexed }] }` — the seed corpus union whatever is actually indexed in Qdrant, with real arXiv metadata.                                                       |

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
  is the fallback store (Map-backed, lost on restart).
- `src/exchange-store-prisma.ts` — `createPrismaExchangeStore`, the
  Postgres-backed `ExchangeStore` implementation, used when `DATABASE_URL`
  is set.
- `src/server.ts` — `createApp({ agentClient, exchangeStore })`; tests inject
  fakes, `src/index.ts` composes the real dependencies (including picking
  the exchange store and disconnecting Prisma on `SIGTERM`/`SIGINT`).

## Deferred

Auth / identity, forwarding chat `history` to the agent, real usage
accounting, manual PDF/HTML ingestion payloads, and the agent-service's
`summary_store.db` → Postgres migration. See
`docs/superpowers/specs/2026-06-30-backend-vertical-slice-design.md` and
`docs/superpowers/specs/2026-07-07-postgres-schema-design.md`.
