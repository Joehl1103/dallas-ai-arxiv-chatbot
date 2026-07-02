# Backend Vertical Slice — Design Spec

**Issue:** #3
**Follow-up:** #4 (reconcile frontend↔backend contract)
**Date:** 2026-06-30
**Scope:** Stand up the Express + TypeScript backend with one mock endpoint and prove a browser round-trip. No database, no agent call, no auth.

---

## Goal

Build the pipe before the intelligence. Stand up an Express server and a single
endpoint that returns a **mock** response shaped like the future real API
contract, and prove a browser can call it and render the result. Once a request
flows browser → backend → response cleanly with fake data, every real piece
(Postgres, the partner FastAPI `/ask` call) drops into a structure we already
trust. This de-risks the plumbing independently of the parts we don't control yet.

## Non-Goals

- Postgres / Prisma (the relational store + ORM) — iteration 2.
- The real partner FastAPI `/ask` call — iteration 2.
- Persistence flow (load history → save user msg → call /ask → save answer) — iteration 2.
- Auth / identity (`user_id`, `session_id`) — iteration 2.
- Wiring the real React frontend — issue #4 (it lives on the unmerged
  `feature/2-arxiv-chatbot-ui` branch, not on master).

## Architecture

A small Express app, three well-bounded units in a functional style. Each unit
has one purpose and can be understood on its own.

| Unit | Purpose | Depends on |
|---|---|---|
| `src/types.ts` | The HTTP contract types (`AskResponse`, `Source`, `Usage`). Importable so the frontend can later share one definition. | none |
| `src/mock.ts` | The single hardcoded mock `AskResponse` object. One place to change the fake data. | `types.ts` |
| `src/server.ts` | Builds the Express app: CORS, `GET /health`, `POST /api/chat`. Exports the app (for tests) and starts the listener. | `express`, `cors`, `mock.ts`, `types.ts` |

### Endpoints

- `GET /health` → `200 { "status": "ok" }`. Proves the server boots.
- `POST /api/chat` → `200` with the mock `AskResponse`. The handler **ignores the
  request body** this iteration — it always returns the same mock.

### CORS

CORS is enabled app-wide via the `cors` middleware. The future Vite dev server
runs on a different origin/port, so without it the browser blocks the call. For
this slice we allow all origins (dev-only); locking it down to a specific origin
is a later concern.

## The mock response shape

Matches the contract now so nothing downstream has to change later:

```json
{
  "answer": "DPR replaces sparse retrieval with dense embeddings... [1]",
  "sources": [
    { "n": 1, "title": "DPR", "section": "Method", "text": "..." }
  ],
  "usage": { "input_tokens": 0, "output_tokens": 0, "cost_usd": 0 },
  "trace_id": "mock-000"
}
```

Contract types:

```ts
export interface Source {
  n: number
  title: string
  section: string
  text: string
}

export interface Usage {
  input_tokens: number
  output_tokens: number
  cost_usd: number
}

export interface AskResponse {
  answer: string
  sources: Source[]
  usage: Usage
  trace_id: string
}
```

## Flow (this iteration)

```mermaid
flowchart LR
    BR[Browser test client] -->|POST /api/chat| EP[Express handler]
    EP -->|hardcoded JSON| BR
    EP -. deferred .-> DB[(Postgres via Prisma)]
    EP -. deferred .-> API[Partner FastAPI /ask]
```

Solid lines are live this iteration. Dashed lines are deferred — the handler does
not touch them yet.

## Browser round-trip proof

The real React frontend is on the unmerged `feature/2-arxiv-chatbot-ui` branch,
so it is not present in this worktree. To still prove the round-trip in the
browser, this slice ships a tiny throwaway test client:

- `backend/public/test-client.html` — a single self-contained page: an input box,
  a submit button, and a small script that `fetch`es `POST /api/chat`, shows a
  loading state while waiting, then renders `answer` and the `sources` list.
- It is styled loosely after the frontend design doc's dark theme (`#09090b`) so
  it reads like the eventual UI, but it is a **test harness, not production code**.
  It is removed (or superseded) when issue #4 wires in the real frontend.

This satisfies the "round-trip works in the browser against fake data" checkpoint
without duplicating the real frontend onto master.

## Error handling

Minimal this iteration — the handler always succeeds with the mock. The only
real-world failure surface is the browser failing to reach the server (server
not running / wrong port), which the test client renders as an inline error
message. Real error semantics (timeouts, partner-call failures, what's left in
Postgres) are an iteration-2 concern.

## Testing

Per the project testing rules (TDD, tests first; integration tests as a
first-class layer):

- **Integration (Vitest + supertest):** drive the real exported Express app.
  - `GET /health` → 200 `{ status: "ok" }`.
  - `POST /api/chat` → 200 and the body deep-equals the exact mock shape
    (`answer`, `sources`, `usage`, `trace_id`), regardless of request body.
  - The `/api/chat` response carries an `Access-Control-Allow-Origin` header
    (CORS is on).
- **Manual / live:** `backend/public/test-client.html` opened in Chrome via the
  extension — type a question, watch loading → rendered answer + sources, confirm
  no CORS error in the console and the outbound POST in the Network tab.

Tests are written first and define "done": implementation is complete when they
go green.

## File layout (inside the worktree)

```
backend/
  package.json
  tsconfig.json
  vitest.config.ts
  src/
    types.ts            # AskResponse, Source, Usage
    mock.ts             # the hardcoded mock AskResponse
    server.ts           # Express app: CORS, /health, POST /api/chat
    index.ts            # starts the listener (thin entry; imports app from server.ts)
    server.test.ts      # integration tests (supertest against the app)
  public/
    test-client.html    # throwaway browser round-trip harness
docs/superpowers/specs/
  2026-06-30-backend-vertical-slice-design.md   # this file
```

`server.ts` exports the app without listening; `index.ts` imports it and calls
`listen`. This split lets the tests import the app directly (no port, no live
socket) while the dev entry still boots a real server.

## Definition of done (checkpoint)

Do not advance to iteration 2 until all of these pass:

- `GET /health` returns ok — proves the server boots.
- `POST /api/chat` returns the mock JSON above.
- The browser test client sends a question, renders the mock answer plus its
  citations, and shows a loading state while it waits.
- The whole round-trip works in the browser against fake data.
- Integration tests are green.

## Open questions (deferred to iteration 2 / issue #4)

1. **Contract confirmation.** The request/response JSON is drafted from the role
   doc. Confirm the exact shape with the partner before iteration 2 — both sides
   code against it.
2. **Real `/ask` — buffered or streamed?** Decision for now: buffered. Confirm
   the partner buffers on their side, otherwise we'd consume a stream just to
   re-buffer it.
3. **Failure behavior.** When the real call errors/times out, what does
   `/api/chat` return and what's left in Postgres? Tentative: user message saved,
   assistant message absent, return an error status the frontend renders as
   "retry."
4. **Auth / identity.** Where do `user_id` / `session_id` come from? Ignored for
   the mock; needs a real answer before sessions and dashboards exist.

## Git workflow

- Branch: `feature/3-backend-vertical-slice`, worktree `.worktrees/issue-3`,
  based off `master`.
- One PR tied to issue #3.
- Follow-up issue #4 tracks reconciling this backend's `/api/chat` buffered
  contract with the frontend's `/ask` streamed contract.
