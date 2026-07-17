# Wiki instructions

Repository-specific guidance for OpenWiki. This file is read on every run and
is not regenerated — edit it to steer what the wiki covers.

## Scope and priorities

- This is a RAG chatbot over a seeded ArXiv corpus, split into three
  independent packages plus a repo-level integration suite: `app-frontend/`
  (Vite + React 19 + TypeScript), `app-backend/` (Express 5 + TypeScript,
  port 3001), and `agent-service/` (Python FastAPI RAG engine, port 8000).
- Prioritize the cross-service HTTP contract (backend `POST /api/chat` →
  agent `POST /ask`, `AskResponse`/citation shapes, the `GET /corpus` proxy
  chain) and the agentic RAG flow in `agent-service/agentic_rag/` — the Deep
  Agent graph that fronts `POST /ask`.
- Document the dependency-injection pattern shared by both Node packages
  (`createApp(deps)` in `server.ts` vs. composition in `index.ts`) and the
  test layers (colocated unit tests, `test/integration/`, and the hermetic
  pytest suite under `agent-service/tests/`).

## Exclusions

- Skip generated/runtime state: `agent-service/qdrant_data/`, `node_modules/`,
  virtualenvs, build output.
- `agent-service/scripts/test_*.py` are manual smoke scripts, not part of the
  test suite — mention them only in passing.
- `docs/reference/` and `docs/superpowers/` are historical design bundles;
  treat current code as the source of truth when they disagree.
