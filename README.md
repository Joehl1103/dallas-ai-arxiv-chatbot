# Dallas AI ArXiv Chatbot

A RAG chatbot over a seeded ArXiv corpus. The repo is split into three
independent packages plus a repo-level integration suite:

| Path                | What it is                                              |
| ------------------- | ------------------------------------------------------- |
| `app-frontend/`     | Vite + React + TypeScript chat UI (see its README)      |
| `app-backend/`      | Express orchestrator exposing `POST /api/chat` and `POST /api/ingest` (see its README) |
| `agent-service/`    | FastAPI RAG engine: ingestion, Qdrant retrieval, LLM answers (see its README) |
| `test/integration/` | Cross-service tests that run the real backend over HTTP |

## Running the app locally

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
