# Dallas AI ArXiv Chatbot

A RAG chatbot over a seeded ArXiv corpus. The repo is split into three
independent packages plus repo-level integration and E2E test suites:

| Path                | What it is                                              |
| ------------------- | ------------------------------------------------------- |
| `app-frontend/`     | Vite + React + TypeScript chat UI (see its README)      |
| `app-backend/`      | Express orchestrator exposing `POST /api/chat` and `POST /api/ingest` (see its README) |
| `agent-service/`    | FastAPI RAG engine: ingestion, Qdrant retrieval, LLM answers (see its README) |
| `test/integration/` | Cross-service tests that run the real backend over HTTP |
| `test/e2e/`         | Playwright tests that drive a real browser against the real frontend + backend (agent faked) |

See [CONTRIBUTING.md](CONTRIBUTING.md) for required Node version, dependency
install conventions, and PR expectations. See [ROADMAP.md](ROADMAP.md) for the
active multi-PR epics (token streaming, identity & persistence, corpus & ingest,
production readiness) and the wider product direction.

## Running the app with Docker Compose (recommended)

One command brings up all four services (frontend, backend, agent, postgres)
on a shared network. **Ollama must be running natively on the host first** —
it is not containerized (so it can use your Mac's GPU and your
already-downloaded models); the agent reaches it via `host.docker.internal`.

```bash
# Terminal 1 — Ollama on the host (pull models per agent-service/README.md)
ollama serve

# Terminal 2 — build and start all four services
docker compose -f docker-compose.dev.yaml up --build
```

Then open the frontend at http://localhost:5173. Source is bind-mounted, so
edits hot-reload inside the containers without rebuilding.

Each service reinstalls its dependencies at container startup. So after adding a
dependency to `requirements.txt` or `package.json`, recreate or restart the
service to rerun that install — `docker compose -f docker-compose.dev.yaml up`
(which recreates changed services) or `docker compose -f docker-compose.dev.yaml
restart <service>`. No `--build` needed; that's only for changes to a
`dev.Dockerfile` or its base image.

Seed the vector database once before the first chat. Either click **Ingest
corpus** on the frontend's Sources page (`/sources`), or call the endpoint
directly:

```bash
curl -X POST http://localhost:3001/api/ingest -H 'Content-Type: application/json' -d '{}'
```

Until the corpus is seeded, the Sources page and the chat's reference sidebar
show "No papers ingested yet." (they list only papers actually indexed, not
the seed set), and asking a question returns a clear "ingest the corpus first"
message in the chat rather than an error.

Under Compose, services address each other by name: the backend reaches the
agent at `http://agent:8000` and Postgres at `postgres:5432`, and the agent
reaches host Ollama at `http://host.docker.internal:11434`. `VITE_API_URL`
stays `http://localhost:3001` because the browser (on your host) calls it, not
a container. Ingested papers persist in the `qdrant_data` named volume, and
chat history (users, sessions, exchanges, citations) persists in the
`postgres_data` named volume, across restarts.

The backend picks its exchange store at startup based on whether
`DATABASE_URL` is set: with Postgres running and `DATABASE_URL` set (the
Compose default), chat history is written to Postgres via Prisma; otherwise
it falls back to an in-memory store that is lost on restart. On a fresh
`postgres_data` volume, apply the schema once before the first chat:

```bash
cd app-backend
DATABASE_URL=postgresql://app:app@localhost:5432/arxiv_chatbot npx prisma migrate deploy
```

(Migrations are idempotent — safe to re-run; `migrate deploy` reports "No
pending migrations" once the schema is already current.)

## Running the app locally (without Docker)

Four processes, in separate terminals:

```bash
# Terminal 1 — Ollama (LLM + embeddings; pull models per agent-service/README.md)
ollama serve

# Terminal 2 — agent service on http://localhost:8000
cd agent-service && uvicorn app.main:app --port 8000

# Terminal 3 — app backend on http://localhost:3001
cd app-backend && npm install && npm run dev

# Terminal 4 — frontend on http://localhost:5173
cd app-frontend && npm install && npm run dev
```

Before the first chat, seed the vector database (one-time; takes a few
minutes — it downloads and embeds the agent service's default paper set).
Click **Ingest corpus** on the Sources page (`/sources`), or call the endpoint
directly:

```bash
curl -X POST http://localhost:3001/api/ingest -H 'Content-Type: application/json' -d '{}'
```

The frontend reads `VITE_API_URL` (default `http://localhost:3001`) and posts
to `POST /api/chat`. The backend reads `AGENT_SERVICE_URL` (default
`http://localhost:8000`) to reach the agent service. See the `.env.example`
in each package.

Without a `DATABASE_URL` set in this shell, the backend logs "Exchange
store: in-memory" and chat history does not survive a restart — this is the
default when running `npm run dev` outside Compose. To get Postgres
persistence locally too, start just the `postgres` service from Compose
(`docker compose -f docker-compose.dev.yaml up -d postgres`), apply
migrations once (see above), then export `DATABASE_URL` before `npm run dev`.

## Tests

The project follows a four-layer test pyramid:

| Layer           | Where                                    | Boundary                                             | How to run                           |
| --------------- | ---------------------------------------- | ---------------------------------------------------- | ------------------------------------ |
| **Unit**        | `app-frontend/src/**`, `app-backend/src/**` | one function, I/O mocked                             | `cd app-frontend && npm test` / `cd app-backend && npm test` |
| **Agent (Python)** | `agent-service/tests/`                | `/ask` + `/papers` via FastAPI's `TestClient`, retriever/LLM faked | `cd agent-service && make test` |
| **Integration** | `test/integration/`                      | whole workflow via the real backend, HTTP over a socket | `npm run test:integration` (repo root) |
| **E2E**         | `test/e2e/`                               | real Chromium browser against the real frontend build + real backend, only the agent service faked | `npm run test:e2e` (repo root) |

All five CI jobs run automatically on every push and pull request via
`.github/workflows/ci.yml` (frontend and backend each get their own job, so the
four test layers above map to five jobs). Every suite is hermetic — no Ollama,
Qdrant, or network — so CI stays fast and deterministic.

### Code review

CodeRabbit reviews PRs automatically but is capped on the free tier (4
PRs/hour). If it's rate-limited, a repo collaborator can comment
**`@nous full review`** on the PR to trigger
`.github/workflows/nous-review-fallback.yml` — a manual fallback that reviews
the diff via the Nous Research API (`z-ai/glm-5.2`) using
`alibaba/open-code-review`.

### Issue triage agent

`.github/workflows/issue-triage.yml` runs daily (and on manual
`workflow_dispatch`) to review every open issue and flag drift between the
tracker and the repo: overlapping/duplicate issues, issues that already
shipped, merged-PR-but-still-open issues, unstructured placeholders, and
low-activity issues. It never mutates any issue except the single pinned
**"🧹 Issue Triage Report"** issue it owns — every finding is a suggestion
plus a copy-pasteable `gh` command for a human to run. Deterministic checks
(`.github/scripts/issue_triage/flags.py`) always run; semantic judgment
(overlap clustering, already-done detection) uses the same Nous Research API
as the review fallback above, and degrades to deterministic-only findings if
that call fails. See
`docs/superpowers/specs/2026-07-14-issue-triage-agent-design.md` for the full
design and `.github/scripts/issue_triage/test/` for its offline pytest suite
(`cd .github/scripts/issue_triage && python -m pytest`).

The agent-service pytest suite exercises the `/ask` pipeline with the retriever
and LLM faked, so it runs without Ollama or Qdrant.

The integration suite spawns the real Express backend as a subprocess (on a
configurable `PORT`) pointed at a fake in-process agent service, and asserts
`POST /api/chat` returns the agreed shape (`{ answer, sources, usage,
trace_id }`), `POST /api/ingest` proxies the agent's ingest summary, and the
CORS preflight succeeds. It uses no live credentials and no external network —
no Ollama or Qdrant needed.

```bash
# From the repo root:
npm install
npm run test:integration
```

The E2E suite (`playwright.config.ts`, repo root) boots the real frontend
(built with `vite build`, served via `vite preview`) and the real backend as
subprocesses, pointed at a stateful fake agent — the same fake used by the
integration suite, but tracking real "ingested / not ingested" state so
specs can drive a genuine empty → ingest → populated journey. Chromium only
for now. It needs each package's dependencies installed and Playwright's
browser binary:

```bash
# From the repo root:
npm install
npx playwright install chromium
cd app-backend && npm install && cd ..
cd app-frontend && npm install && cd ..
npm run test:e2e
```

## AI Agent

An AI agent is connected to this repository via a Hermes Agent webhook
integration. It can participate in issues, pull requests, and discussions,
answer questions, suggest fixes, and open PRs with code changes.

### How to interact

Mention **`@hermes`** in any issue comment, PR comment, or discussion thread.
The agent will read the full thread, analyze the codebase, and respond.

#### Issues

Open an issue describing the problem or feature, then comment:

```
@hermes Can you look into this and propose a fix?
```

The agent will:
- Read the issue body and all comments for context
- Clone the repo and locate relevant code
- Comment with analysis and suggestions
- If code changes are warranted, create a branch and open a PR linked to the issue

#### Pull Requests

Comment on any PR to get the agent's input:

```
@hermes Review this PR and suggest improvements
@hermes Can you fix the failing tests in CI?
@hermes Explain the changes in src/agent-client.ts
```

The agent will read the diff, review the code, and post comments or push fixes.

#### Discussions

Start or reply in a GitHub Discussion:

```
@hermes What would be the best approach for implementing token streaming?
```

The agent will participate in the discussion with architectural advice and
code references.

### What the agent can do

| Capability | Example |
| ---------- | ------- |
| Answer questions | `@hermes How does the ingestion pipeline work?` |
| Triage issues | `@hermes Can you reproduce this and confirm the bug?` |
| Propose fixes | `@hermes Suggest a fix for the 502 error handling` |
| Open PRs | `@hermes Implement null handling for the ExchangeStore` |
| Review code | `@hermes Review the changes in PR #12` |
| Explain code | `@hermes Walk me through the RAG retrieval flow` |

### How it works

The agent is powered by a Hermes Agent instance running on a self-hosted
server, using an OpenAI-compatible LLM endpoint (Ollama Cloud). GitHub
webhook events (issue comments, PR comments, discussions) are forwarded
to the Hermes gateway, which triggers an agent run. The agent reads the
repo context, performs analysis or code changes, and responds via GitHub
comments or pull requests.

No Anthropic API key is required — the agent uses an open-source model
backend. The `CLAUDE.md` file in the repo root provides project-specific
context that the agent reads automatically.

## Contributors

- [Joehl1103](https://github.com/Joehl1103)
- [hvmehta](https://github.com/hvmehta)
- [siddhanttiwari19](https://github.com/siddhanttiwari19)
