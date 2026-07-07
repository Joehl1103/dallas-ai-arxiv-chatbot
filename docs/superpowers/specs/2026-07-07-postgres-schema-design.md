# Postgres Database Schema — Design

**Date:** 2026-07-07
**Issue:** [#16 — Swap in-memory ExchangeStore for Prisma-backed persistence](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/16)
**Related:** [#26 — stub login page](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/26), [#27 — Qdrant retrieval scope](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/27)

## Scope

One Postgres database owns all durable relational state for the system:
the app-backend's chat data (users, sessions, exchanges, citations), the
paper catalog with per-user ingestion records, and the agent-service's
summary cache. Vectors stay in Qdrant — it exists specifically for
similarity search; citations reference Qdrant chunks by `chunk_id`
snapshot only.

Guiding principle applied throughout: **normalize facts that have one
true home; snapshot facts that describe a moment in time.**

## Entity overview

```
users ──< sessions ──< exchanges ──< citations >── papers
  │                                                  │
  └────────────< user_papers >───────────────────────┤
                                                     │
                                        summaries >──┘
```

- `users` / `sessions` / `exchanges` / `citations` — the chat hierarchy.
  A session is a container; "resume a session" = load its exchanges
  ordered by `created_at`.
- `papers` — global catalog, one row per paper regardless of how many
  users ingest it.
- `user_papers` — many-to-many: who ingested what, when.
- `summaries` — the agent's cache of expensive LLM-generated paper
  digests, keyed by (paper, model, prompt_version). Replaces the
  agent-service's SQLite `summary_store.db`.

## Schema (DDL)

```sql
CREATE TABLE users (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username   text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      text,                    -- first query truncated to ~60 chars; app sets it
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE exchanges (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),  -- doubles as trace_id
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  query      text NOT NULL,
  answer     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE papers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  arxiv_id   text UNIQUE,             -- nullable: future PDF/HTML ingestion has no arxiv id
  title      text NOT NULL,
  source_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_papers (
  user_id     uuid NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  paper_id    uuid NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, paper_id)
);

CREATE TABLE citations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exchange_id     uuid NOT NULL REFERENCES exchanges(id) ON DELETE CASCADE,
  paper_id        uuid NOT NULL REFERENCES papers(id)    ON DELETE RESTRICT,
  citation_number smallint NOT NULL,  -- matches the [n] markers in the answer text
  score           real NOT NULL,      -- Qdrant similarity at retrieval time, snapshot
  section         text NOT NULL,
  chunk_id        text NOT NULL,      -- Qdrant point id, snapshot
  chunk_index     integer NOT NULL,
  snippet         text NOT NULL,      -- the text shown to the user, snapshot
  UNIQUE (exchange_id, citation_number)
);

CREATE TABLE summaries (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id       uuid NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  model          text NOT NULL,
  prompt_version text NOT NULL,
  payload        jsonb NOT NULL,      -- shape varies by prompt version — legitimate JSONB
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (paper_id, model, prompt_version)
);

CREATE INDEX idx_sessions_user_id     ON sessions(user_id);
CREATE INDEX idx_exchanges_session_id ON exchanges(session_id);
CREATE INDEX idx_citations_exchange_id ON citations(exchange_id);
CREATE INDEX idx_citations_paper_id   ON citations(paper_id);
```

## Key decisions

| Decision | Choice | Why |
|---|---|---|
| Citations storage | papers table + snapshot citation rows (not JSONB, not mirrored chunks) | Paper-facts (title, url) normalize into `papers`; moment-facts (score, snippet, citation_number) stay on the row so history shows exactly what the user saw even after re-ingest. Mirroring chunks would make Postgres duplicate Qdrant's data. |
| `papers` primary key | surrogate `uuid`, `arxiv_id` UNIQUE nullable | Future PDF/HTML ingestion has no arxiv id (`types.ts` already anticipates this); natural-key PK would force a migration. |
| `exchanges` has no `user_id` | owner reachable via `session → user` | Storing it twice is a 3NF violation and a drift risk. |
| Delete rules | exchange→citations CASCADE, paper→citations RESTRICT | Citations are meaningless without their exchange; but deleting a paper that chat history cites should be blocked to protect history. |
| `summaries` key | UNIQUE (paper_id, model, prompt_version) | Normalized version of SQLite's mashed string key `"{arxiv_id}::{model}::{prompt_version}"`. A summary from a different model/prompt is a different artifact. |
| One database (no NoSQL split) | everything relational in Postgres; JSONB only for `summaries.payload` | Chat volume is textbook OLTP. Polyglot persistence costs cross-store FKs and transactions; adopt only under measured scale pressure. Qdrant is the one justified specialized store (vector search). |
| Session title | first query truncated to ~60 chars | Zero machinery; nullable text column so smarter titling can replace it later. |
| Login vs register | single `POST /api/login` find-or-create by username | Username-only stub has no credential to establish, so the flows collapse (see #26). |

## Data flow (who writes what)

**`POST /api/chat` (app-backend):**
1. Resolve the user (find-or-create by username until #26 wires real login).
2. Resolve the session. **Bridge decision:** the frontend has no session
   concept yet, so each exchange currently creates a new session titled
   from its query. When the frontend later sends a `session_id`,
   exchanges append to existing sessions instead — no schema change.
3. Upsert `papers` rows from the agent's citations (by `arxiv_id`) so
   the catalog populates organically.
4. Insert the `exchange` + its `citations` in one transaction.

**`POST /api/ingest`:** upserts `papers` for each indexed arxiv id.
Populating `user_papers` requires knowing *which user* ingested — that
lands with #26 (login) and the #27 decision.

**Agent-service summaries:** the `summaries` table replaces
`summary_store.db`; migrating the Python service's reads/writes to
Postgres is staged separately (below) since it crosses a service
boundary.

## Staged implementation plan (one branch, one PR, one commit per stage)

- **Stage A — infrastructure:** Postgres service in
  `docker-compose.dev.yaml` (+ named volume), Prisma added to
  `app-backend`, `schema.prisma` mirroring the DDL above, initial
  migration, `DATABASE_URL` in `.env.example`.
- **Stage B — Prisma-backed store (TDD):** `createPrismaExchangeStore()`
  implementing the existing `ExchangeStore` interface: find-or-create
  user, create session (title from query), upsert papers, insert
  exchange + citations transactionally. Unit tests against the interface
  contract; in-memory implementation stays for fast tests.
- **Stage C — composition swap:** `index.ts` picks the Prisma store when
  `DATABASE_URL` is set, in-memory otherwise (dev without Docker still
  works). Integration suite still passes with no route changes.
- **Stage D — deferred follow-ups (not in this PR):** agent-service
  `summary_store.db` → Postgres migration; `user_papers` population
  (blocked on #26/#27); session/list/resume API endpoints.

## Testing

- Unit: Prisma store methods with a test database (or mocked client for
  pure logic); in-memory store keeps existing tests fast.
- Integration: existing suite in `test/integration/` must pass unchanged
  when no `DATABASE_URL` is set (in-memory fallback proves the interface
  contract held).
- Manual smoke (AC on #16): bring up compose, chat once, restart the
  backend container, confirm the exchange survives.
