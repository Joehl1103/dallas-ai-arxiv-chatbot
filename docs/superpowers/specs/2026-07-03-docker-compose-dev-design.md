# Docker Compose (dev) — Design

**Issue:** #20
**Branch:** `chore/20-docker-compose`
**Date:** 2026-07-03

## Goal

Start all three services — `app-frontend` (Vite/React), `app-backend` (Express),
`agent-service` (FastAPI) — with a single command, on a shared Docker network,
addressing each other by service name. Preserve the current hot-reload dev
workflow.

## Architecture

```
your Mac
├── Ollama (native, :11434)  ◄──────────────┐
│                                           │ host.docker.internal
└── compose network "app-net"               │
     ├── frontend  (Vite dev, :5173) ──► backend
     ├── backend   (Express, :3001)  ──► agent-service
     └── agent     (FastAPI, :8000)  ──► Ollama (host) + embedded Qdrant (volume)
```

Inside compose, `localhost` means "this container." So server-to-server calls
use **container names**:

| Var | Native | Compose | Why |
|---|---|---|---|
| `AGENT_SERVICE_URL` (backend) | `http://localhost:8000` | `http://agent:8000` | backend → agent, container-to-container |
| `OLLAMA_BASE_URL` (agent) | `http://localhost:11434` | `http://host.docker.internal:11434` | agent → Ollama on the host |
| `VITE_API_URL` (frontend) | `http://localhost:3001` | `http://localhost:3001` | the **browser** (on the host) calls this, not a container |

## Decisions

- **Ollama stays native.** Reached via `host.docker.internal`. Avoids CPU-only
  Ollama-in-Docker on Mac and model re-downloads.
- **Qdrant is embedded** (`QdrantClient(path="./qdrant_data")`), not a server.
  No Qdrant container — just a named volume so ingested data persists.
- **Dev-flavored filenames** (`dev.Dockerfile`, `docker-compose.dev.yaml`) leave
  room for prod variants without collision.
- **Vite must bind `0.0.0.0`** (`--host`) or it's unreachable from outside the
  container. Done via the compose `command`, not package.json.
- **`.env` excluded from images** so compose env vars win over any baked-in
  `.env` (pydantic-settings reads `.env` by default).

## Files

- `agent-service/dev.Dockerfile` — Python 3.12, `pip install -r requirements.txt`,
  `uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload`.
- `app-backend/dev.Dockerfile` — Node, `npm install`, `npm run dev` (tsx watch).
- `app-frontend/dev.Dockerfile` — Node, `npm install`, `npm run dev -- --host`.
- `docker-compose.dev.yaml` (root) — three services, shared network, Qdrant
  volume, env overrides, source bind-mounts.
- `.dockerignore` per service — excludes `node_modules`, `.venv`, `.env`,
  `qdrant_data`, build output.

## Startup ordering & resilience

`depends_on` orders container *start* (agent → backend → frontend) but not
*readiness*. The backend already throws typed `AgentServiceError` and the
frontend handles backend errors, so a not-yet-ready dependency yields a
transient error that resolves on retry. Healthchecks deferred until proven
necessary.

Ollama must be running on the host before `docker compose up`.

## Verification

1. `docker compose -f docker-compose.dev.yaml up --build` — all three start.
2. `curl localhost:8000/health` → agent model settings.
3. `curl localhost:3001/api/...` → backend up.
4. Open `localhost:5173`, confirm chat page loads and a message round-trips
   frontend → backend → agent → Ollama.
5. Edit a source file, confirm hot-reload fires in the running container.
