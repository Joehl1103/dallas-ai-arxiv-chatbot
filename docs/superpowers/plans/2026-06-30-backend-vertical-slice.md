# Backend Vertical Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up an Express + TypeScript backend with a `GET /health` route and a `POST /api/chat` route that returns a hardcoded mock response, plus a throwaway browser client proving the round-trip.

**Architecture:** A small Express app split into focused units — contract types (`types.ts`), the mock data (`mock.ts`), the app factory (`server.ts`), and a thin listener entry (`index.ts`). The app is exported without listening so integration tests drive it directly via supertest. CORS is enabled app-wide for the future Vite dev origin.

**Tech Stack:** Node.js, TypeScript, Express 5, `cors`, Vitest + supertest (testing), `tsx` (dev/run TS without a build step).

## Global Constraints

- All backend source is **TypeScript** under `backend/`.
- Contract response shape is fixed: `{ answer: string, sources: Source[], usage: Usage, trace_id: string }` — see `types.ts` task for exact field types.
- `POST /api/chat` **ignores the request body** this iteration and always returns the mock.
- CORS enabled app-wide (allow all origins; dev-only).
- `server.ts` exports the Express `app` WITHOUT calling `listen`; only `index.ts` calls `listen`. Tests import `app` directly.
- Dev server port: `3001` (Vite dev defaults to 5173; keep them distinct).
- Functional style, small files, comprehensive comments per the project rules.

---

## File Structure

```
backend/
  package.json          # deps, scripts (dev, start, test)
  tsconfig.json         # TS config for Node + ESM
  vitest.config.ts      # Vitest node environment
  README.md             # what the backend is, how to run/test
  src/
    types.ts            # AskResponse, Source, Usage
    mock.ts             # MOCK_RESPONSE: AskResponse
    server.ts           # createApp() -> Express app (CORS, /health, POST /api/chat)
    index.ts            # imports createApp, listens on PORT
    server.test.ts      # supertest integration tests against createApp()
  public/
    test-client.html    # throwaway browser round-trip harness
```

---

### Task 1: Project scaffold (package.json, tsconfig, vitest config)

**Files:**
- Create: `backend/package.json`
- Create: `backend/tsconfig.json`
- Create: `backend/vitest.config.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: an installable Node project with scripts `dev`, `start`, `test`; TypeScript + ESM config; Vitest configured for the `node` environment. Later tasks rely on `npm test` running `vitest run` and on `tsx` being available for `dev`/`start`.

- [ ] **Step 1: Create `backend/package.json`**

```json
{
  "name": "backend",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "start": "tsx src/index.ts",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "express": "^5.1.0"
  },
  "devDependencies": {
    "@types/cors": "^2.8.17",
    "@types/express": "^5.0.0",
    "@types/supertest": "^6.0.2",
    "supertest": "^7.0.0",
    "tsx": "^4.19.2",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

- [ ] **Step 2: Create `backend/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "esModuleInterop": true,
    "strict": true,
    "skipLibCheck": true,
    "types": ["node"],
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `backend/vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config"

// Vitest runs the integration tests in a Node environment (no DOM needed —
// we drive the Express app directly via supertest).
export default defineConfig({
  test: {
    environment: "node",
  },
})
```

- [ ] **Step 4: Install dependencies**

Run: `cd backend && npm install`
Expected: `node_modules/` created, no error. (A lockfile `package-lock.json` is generated.)

- [ ] **Step 5: Commit**

```bash
git add backend/package.json backend/tsconfig.json backend/vitest.config.ts backend/package-lock.json
git commit -m "chore(#3): scaffold backend (express + ts + vitest)"
```

---

### Task 2: Contract types

**Files:**
- Create: `backend/src/types.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: exported interfaces `Source`, `Usage`, `AskResponse`. Later tasks import these:
  - `Source = { n: number; title: string; section: string; text: string }`
  - `Usage = { input_tokens: number; output_tokens: number; cost_usd: number }`
  - `AskResponse = { answer: string; sources: Source[]; usage: Usage; trace_id: string }`

- [ ] **Step 1: Create `backend/src/types.ts`**

```ts
// The HTTP contract types for the chat endpoint. Kept in one file so the
// frontend can later share a single definition of the response shape.

// One cited source returned alongside an answer.
export interface Source {
  n: number // citation number, matches the [n] markers in `answer`
  title: string // paper / document title
  section: string // section the snippet came from
  text: string // the snippet text
}

// Token + cost accounting for one chat turn. Zeroed in the mock.
export interface Usage {
  input_tokens: number
  output_tokens: number
  cost_usd: number
}

// The full response body for POST /api/chat.
export interface AskResponse {
  answer: string // the assistant's answer, may contain [n] citation markers
  sources: Source[] // the sources backing the answer
  usage: Usage // token + cost accounting
  trace_id: string // id for correlating this turn in logs/traces
}
```

- [ ] **Step 2: Type-check the file**

Run: `cd backend && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add backend/src/types.ts
git commit -m "feat(#3): add chat contract types"
```

---

### Task 3: Mock response data

**Files:**
- Create: `backend/src/mock.ts`
- Test: covered by Task 4's integration test (the mock is asserted there).

**Interfaces:**
- Consumes: `AskResponse` from `types.ts`.
- Produces: `export const MOCK_RESPONSE: AskResponse` — the single hardcoded mock object returned by `POST /api/chat`.

- [ ] **Step 1: Create `backend/src/mock.ts`**

```ts
import type { AskResponse } from "./types"

// The hardcoded mock returned by POST /api/chat this iteration. One place to
// change the fake data. Replaced by the real partner /ask call in iteration 2.
export const MOCK_RESPONSE: AskResponse = {
  answer: "DPR replaces sparse retrieval with dense embeddings... [1]",
  sources: [
    {
      n: 1,
      title: "DPR",
      section: "Method",
      text: "...",
    },
  ],
  usage: {
    input_tokens: 0,
    output_tokens: 0,
    cost_usd: 0,
  },
  trace_id: "mock-000",
}
```

- [ ] **Step 2: Type-check the file**

Run: `cd backend && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add backend/src/mock.ts
git commit -m "feat(#3): add hardcoded mock chat response"
```

---

### Task 4: Express app factory with routes (TDD)

**Files:**
- Create: `backend/src/server.ts`
- Test: `backend/src/server.test.ts`

**Interfaces:**
- Consumes: `MOCK_RESPONSE` from `mock.ts`, `cors`, `express`.
- Produces: `export function createApp(): Express` — an Express app with CORS enabled, `GET /health` returning `{ status: "ok" }`, and `POST /api/chat` returning `MOCK_RESPONSE`. `index.ts` and the tests both call `createApp()`.

- [ ] **Step 1: Write the failing tests**

```ts
// backend/src/server.test.ts
import { describe, test, expect } from "vitest"
import request from "supertest"
import { createApp } from "./server"
import { MOCK_RESPONSE } from "./mock"

// Integration tests: drive the real Express app via supertest. No live socket —
// supertest binds an ephemeral port around the app for each request.
describe("backend vertical slice", () => {
  describe("GET /health", () => {
    test("returns 200 and { status: 'ok' } — proves the server boots", async () => {
      const app = createApp()
      const response = await request(app).get("/health")

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ status: "ok" })
    })
  })

  describe("POST /api/chat", () => {
    test("returns 200 and the exact mock response, ignoring the body", async () => {
      const app = createApp()
      const response = await request(app)
        .post("/api/chat")
        .send({ anything: "is ignored this iteration" })

      expect(response.status).toBe(200)
      expect(response.body).toEqual(MOCK_RESPONSE)
    })

    test("sends a CORS header so a cross-origin browser can read it", async () => {
      const app = createApp()
      const response = await request(app)
        .post("/api/chat")
        .set("Origin", "http://localhost:5173")
        .send({})

      expect(response.headers["access-control-allow-origin"]).toBe("*")
    })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npm test`
Expected: FAIL — `createApp` cannot be imported (`server.ts` does not exist yet).

- [ ] **Step 3: Write minimal implementation**

```ts
// backend/src/server.ts
import express, { type Express } from "express"
import cors from "cors"
import { MOCK_RESPONSE } from "./mock"

// Builds the Express app without starting a listener, so tests can drive it
// directly via supertest and index.ts can own the actual listen() call.
export function createApp(): Express {
  const app = express()

  // Enable CORS for all origins. The future Vite dev server runs on a different
  // origin/port, so without this the browser blocks the response. Dev-only —
  // tighten to a specific origin before production.
  app.use(cors())

  // Parse JSON request bodies. The body is ignored this iteration, but parsing
  // it keeps the route shaped like the real one.
  app.use(express.json())

  // Health check — proves the server is up.
  app.get("/health", function handleHealth(_request, response) {
    response.json({ status: "ok" })
  })

  // Chat endpoint — ignores the request body and returns the hardcoded mock.
  // The real partner /ask call replaces the mock in iteration 2.
  app.post("/api/chat", function handleChat(_request, response) {
    response.json(MOCK_RESPONSE)
  })

  return app
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test`
Expected: PASS — all three tests green.

- [ ] **Step 5: Commit**

```bash
git add backend/src/server.ts backend/src/server.test.ts
git commit -m "feat(#3): add express app with /health and POST /api/chat (TDD)"
```

---

### Task 5: Listener entry point

**Files:**
- Create: `backend/src/index.ts`

**Interfaces:**
- Consumes: `createApp` from `server.ts`.
- Produces: a runnable entry — `npm run dev` / `npm start` boots a server on port `3001` (overridable via `PORT`).

- [ ] **Step 1: Create `backend/src/index.ts`**

```ts
import { createApp } from "./server"

// Thin entry point: build the app and start listening. Kept separate from
// server.ts so tests can import the app without opening a real socket.
const PORT = Number(process.env.PORT) || 3001

const app = createApp()

app.listen(PORT, function onListening() {
  console.log(`Backend listening on http://localhost:${PORT}`)
})
```

- [ ] **Step 2: Boot the server and hit both routes**

Run (in one terminal): `cd backend && npm run dev`
Then in another: `curl -s http://localhost:3001/health` and `curl -s -X POST http://localhost:3001/api/chat`
Expected: `/health` → `{"status":"ok"}`; `/api/chat` → the full mock JSON. Stop the server (Ctrl-C).

- [ ] **Step 3: Commit**

```bash
git add backend/src/index.ts
git commit -m "feat(#3): add listener entry point on port 3001"
```

---

### Task 6: Browser round-trip test client

**Files:**
- Create: `backend/public/test-client.html`

**Interfaces:**
- Consumes: the running backend at `http://localhost:3001/api/chat`.
- Produces: a self-contained HTML page (no build, no deps) that proves the browser round-trip: input → loading state → rendered `answer` + `sources`.

- [ ] **Step 1: Create `backend/public/test-client.html`**

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ArXiv Chat — Backend Test Client</title>
    <style>
      /* Loosely matches the frontend design doc's dark theme (#09090b).
         This is a throwaway test harness, not production styling. */
      body {
        background: #09090b;
        color: #e4e4e7;
        font-family: system-ui, sans-serif;
        max-width: 640px;
        margin: 40px auto;
        padding: 0 16px;
      }
      h1 { font-size: 18px; font-weight: 600; }
      form { display: flex; gap: 8px; margin: 16px 0; }
      input {
        flex: 1;
        padding: 10px;
        background: #18181b;
        border: 1px solid #27272a;
        border-radius: 8px;
        color: #e4e4e7;
      }
      button {
        padding: 10px 16px;
        background: #6366f1;
        border: none;
        border-radius: 8px;
        color: white;
        cursor: pointer;
      }
      button:disabled { opacity: 0.5; cursor: not-allowed; }
      .answer { margin-top: 16px; line-height: 1.6; }
      .sources { margin-top: 16px; font-size: 14px; }
      .source {
        background: #18181b;
        border: 1px solid #27272a;
        border-radius: 8px;
        padding: 10px;
        margin-bottom: 8px;
      }
      .error { color: #f87171; margin-top: 16px; }
      .loading { color: #a1a1aa; margin-top: 16px; }
    </style>
  </head>
  <body>
    <h1>ArXiv Chat — Backend Test Client</h1>
    <form id="chat-form">
      <input id="query" type="text" placeholder="Ask something..." autocomplete="off" />
      <button id="submit" type="submit">Send</button>
    </form>
    <div id="output"></div>

    <script>
      // The backend base URL. Matches the listener entry's default port.
      const API_BASE_URL = "http://localhost:3001"

      const form = document.getElementById("chat-form")
      const queryInput = document.getElementById("query")
      const submitButton = document.getElementById("submit")
      const output = document.getElementById("output")

      // Renders the loading state while the request is in flight.
      function showLoading() {
        output.innerHTML = '<div class="loading">Loading...</div>'
      }

      // Renders an error message when the request fails.
      function showError(message) {
        output.innerHTML = '<div class="error">Error: ' + message + "</div>"
      }

      // Renders the answer text and the list of sources.
      function showResponse(data) {
        let html = '<div class="answer">' + data.answer + "</div>"
        html += '<div class="sources">'
        for (const source of data.sources) {
          html +=
            '<div class="source">[' +
            source.n +
            "] <strong>" +
            source.title +
            "</strong> — " +
            source.section +
            "<br>" +
            source.text +
            "</div>"
        }
        html += "</div>"
        output.innerHTML = html
      }

      // Sends the query to the backend and renders the result.
      async function sendQuery(query) {
        showLoading()
        submitButton.disabled = true

        try {
          const response = await fetch(API_BASE_URL + "/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: query }),
          })

          if (!response.ok) {
            throw new Error("Backend responded with status " + response.status)
          }

          const data = await response.json()
          showResponse(data)
        } catch (err) {
          showError(err.message)
        } finally {
          submitButton.disabled = false
        }
      }

      // Wire up the form. Empty/whitespace input is ignored.
      form.addEventListener("submit", function onSubmit(event) {
        event.preventDefault()
        const query = queryInput.value.trim()
        if (query.length === 0) {
          return
        }
        sendQuery(query)
      })
    </script>
  </body>
</html>
```

- [ ] **Step 2: Verify the round-trip in the browser**

Run: start the backend (`cd backend && npm run dev`), then open `backend/public/test-client.html` in Chrome (via the Claude Code Chrome extension). Type a question, submit.
Expected: a brief "Loading..." state, then the mock answer renders with the `[1] DPR — Method` source card. No CORS error in the console; the Network tab shows a 200 POST to `/api/chat`.

- [ ] **Step 3: Commit**

```bash
git add backend/public/test-client.html
git commit -m "feat(#3): add throwaway browser round-trip test client"
```

---

### Task 7: Backend README

**Files:**
- Create: `backend/README.md`

**Interfaces:**
- Consumes: nothing.
- Produces: docs covering what the backend is, how to install/run/test, the endpoints, and the deferred-to-iteration-2 list.

- [ ] **Step 1: Create `backend/README.md`**

```markdown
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
```

- [ ] **Step 2: Commit**

```bash
git add backend/README.md
git commit -m "docs(#3): add backend README"
```

---

## Self-Review

**Spec coverage:**
- Express + TS backend → Tasks 1–5. ✓
- `GET /health` → Task 4 (test + impl). ✓
- `POST /api/chat` returns mock, ignores body → Tasks 3 + 4. ✓
- CORS enabled → Task 4 (impl + dedicated test). ✓
- Mock response shape → Task 2 (types) + Task 3 (data), asserted in Task 4. ✓
- Browser round-trip + loading state → Task 6. ✓
- Integration tests (Vitest) → Task 4. ✓
- Shared-ready contract types → Task 2. ✓
- README (documentation rule) → Task 7. ✓

**Placeholder scan:** No TBD/TODO/"handle edge cases"/"write tests for the above" — every code step has complete code. ✓

**Type consistency:** `createApp()` named identically in Tasks 4 and 5. `MOCK_RESPONSE` named identically in Tasks 3, 4. `AskResponse`/`Source`/`Usage` fields match across types.ts, mock.ts, and the test's `toEqual(MOCK_RESPONSE)`. Port `3001` consistent across index.ts, test-client.html, README. ✓
