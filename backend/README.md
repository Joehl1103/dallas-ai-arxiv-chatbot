# Backend — ArXiv RAG Chatbot

Express + TypeScript backend. **Iteration 1 (vertical slice):** a running server
with a health check and a `POST /api/chat` route that returns a hardcoded mock
response shaped like the future real contract. No database, no agent call yet.

## Run

```bash
cd backend
npm install
npm run dev      # boots on http://localhost:3001 (override with PORT)
```

## Test

```bash
npm test         # Vitest integration tests (supertest against the app)
```

## Endpoints

| Method | Path | Returns |
|---|---|---|
| GET | `/health` | `{ "status": "ok" }` |
| POST | `/api/chat` | the mock `AskResponse` (request body ignored this iteration) |

## Browser round-trip

With the server running, open `public/test-client.html` in a browser. Type a
question and submit — you'll see a loading state, then the mock answer and its
sources. This is a throwaway test harness; the real React frontend is wired in
issue #4.

## Deferred to iteration 2

Postgres + Prisma, the real partner FastAPI `/ask` call, persistence flow,
auth / identity. See `docs/superpowers/specs/2026-06-30-backend-vertical-slice-design.md`.
# Backend Quickstart

## 1) Create environment

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 2) Configure settings

```powershell
Copy-Item .env.example .env
```

Edit `.env` if you want different Ollama models.

## 3) Ensure Ollama models exist

```powershell
ollama pull qwen2.5:7b
ollama pull nomic-embed-text
```

## 4) Run API

```powershell
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## 5) Test health endpoint

Open:

- `http://localhost:8000/health`
- `http://localhost:8000/docs`

Or via PowerShell:

```powershell
Invoke-RestMethod http://localhost:8000/health
```

## Optional: Streamlit test UI

In another terminal:

```powershell
cd backend
streamlit run streamlit_app.py
```

Then open the URL shown by Streamlit and use:
- **Ingest IDs** to load one or more papers
- **Ask** to test question answering with citations
