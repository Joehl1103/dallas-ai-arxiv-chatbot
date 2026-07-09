# Dallas AI ArXiv Chatbot

A RAG chatbot over a seeded ArXiv corpus. The repo is split into three
independent packages plus a repo-level integration suite:

| Path                | What it is                                              |
| ------------------- | ------------------------------------------------------- |
| `app-frontend/`     | Vite + React + TypeScript chat UI (see its README)      |
| `app-backend/`      | Express orchestrator exposing `POST /api/chat` and `POST /api/ingest` (see its README) |
| `agent-service/`    | FastAPI RAG engine: ingestion, Qdrant retrieval, LLM answers (see its README) |
| `test/integration/` | Cross-service tests that run the real backend over HTTP |

## Running the app with Docker Compose (recommended)

One command brings up all three services (frontend, backend, agent) on a shared
network. **Ollama must be running natively on the host first** — it is not
containerized (so it can use your Mac's GPU and your already-downloaded models);
the agent reaches it via `host.docker.internal`.

```bash
# Terminal 1 — Ollama on the host (pull models per agent-service/README.md)
ollama serve

# Terminal 2 — build and start all three services
docker compose -f docker-compose.dev.yaml up --build
```

Then open the frontend at http://localhost:5173. Source is bind-mounted, so
edits hot-reload inside the containers without rebuilding.

Seed the vector database once before the first chat (same as below):

```bash
curl -X POST http://localhost:3001/api/ingest -H 'Content-Type: application/json' -d '{}'
```

Under Compose, services address each other by name: the backend reaches the
agent at `http://agent:8000`, and the agent reaches host Ollama at
`http://host.docker.internal:11434`. `VITE_API_URL` stays `http://localhost:3001`
because the browser (on your host) calls it, not a container. Ingested papers
persist in the `qdrant_data` named volume across restarts.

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
minutes — it downloads and embeds the agent service's default paper set):

```bash
curl -X POST http://localhost:3001/api/ingest -H 'Content-Type: application/json' -d '{}'
```

The frontend reads `VITE_API_URL` (default `http://localhost:3001`) and posts
to `POST /api/chat`. The backend reads `AGENT_SERVICE_URL` (default
`http://localhost:8000`) to reach the agent service. See the `.env.example`
in each package.

## Tests

The project follows a three-layer test pyramid:

| Layer           | Where                                    | Boundary                                             | How to run                           |
| --------------- | ---------------------------------------- | ---------------------------------------------------- | ------------------------------------ |
| **Unit**        | `app-frontend/src/**`, `app-backend/src/**` | one function, I/O mocked                             | `cd app-frontend && npm test` / `cd app-backend && npm test` |
| **Integration** | `test/integration/`                      | whole workflow via the real backend, HTTP over a socket | `npm run test:integration` (repo root) |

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
