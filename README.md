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
