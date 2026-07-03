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
