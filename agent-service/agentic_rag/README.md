# agentic_rag — Standalone Deep Agent service

**Completely separate** from production `app/main.py`. Nothing here is wired into PR #36 or Joehl's integration unless you choose to point at it.

## Architecture

```
Production (unchanged)              Standalone experiment
─────────────────────              ─────────────────────
app/main.py  :8000                 agentic_rag/server.py  :8001
POST /ask → pipeline               POST /ask → Deep Agent graph
Joehl / Docker / PR #36            Local only, your machine
```

## One-time setup

```powershell
cd agent-service

# Deep Agent deps (local .venv only — not in requirements.txt)
.venv\Scripts\python.exe -m pip install -r agentic_rag\requirements-agentic.txt

# Reuse parent .env for Ollama + Qdrant (or copy agentic_rag/.env.example)
```

## Run standalone server

```powershell
cd agent-service
.venv\Scripts\python.exe -m agentic_rag
```

Swagger: http://localhost:8001/docs

Endpoints (same shapes as production where noted):

| Method | Path | Notes |
|--------|------|-------|
| GET | `/health` | `mode: agentic_rag` |
| POST | `/ask` | `{ query, k?, arxiv_id? }` → `{ answer, sources }` |
| GET | `/papers` | Corpus snapshot |

## Test without HTTP

```powershell
.venv\Scripts\python.exe agentic_rag\scripts\test_invoke.py "What problem does DPR solve?"
.venv\Scripts\python.exe agentic_rag\scripts\scratch_agent.py "hi"
```

## Compare with production pipeline

Terminal A — production agent (port 8000):

```powershell
.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
```

Terminal B — agentic standalone (port 8001):

```powershell
.venv\Scripts\python.exe -m agentic_rag
```

Same question to both:

```powershell
curl -X POST http://localhost:8000/ask -H "Content-Type: application/json" -d "{\"query\":\"What is DPR?\"}"
curl -X POST http://localhost:8001/ask -H "Content-Type: application/json" -d "{\"query\":\"What is DPR?\"}"
```

## Optional: point React at agentic service

Only for **local** UI testing — do not change app-backend for Joehl yet.

In `app-frontend/.env.local`:

```
VITE_AGENT_URL=http://localhost:8001
```

(You would add a dev-only bypass in frontend later; not required now.)

## Layout

| Path | Role |
|------|------|
| `server.py` | Standalone FastAPI app |
| `invoke.py` | Graph → `AskResult` adapter |
| `agent.py` | `create_deep_agent()` assembly |
| `tools/` | `@tool` wrappers over existing `app/` code |
| `AGENTS.md` / `skills/` | Behavior in Markdown |

## Revert / delete

Production code is **untouched**. To remove the experiment:

```powershell
Remove-Item -Recurse -Force agent-service\agentic_rag
```

No `git restore` needed — `app/main.py` was never changed for agentic.

## Next steps (when ready)

1. Prove tool-calling + cited answers on :8001
2. Forward `history` in standalone `/ask` request body
3. Separate PR: optional agentic service or merge into main behind flag
