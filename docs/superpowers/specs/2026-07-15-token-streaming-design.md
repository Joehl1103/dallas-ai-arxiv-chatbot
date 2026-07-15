# Token streaming (#22) — slow walkthrough design

**Branch:** `feat/token-streaming` (from `master` at `e2b3302`)  
**Worktree:** `C:\Users\visha\Downloads\ArXivRAG-streaming`  
**Not on this branch:** dual ingest, demo A/B suite, demo deck (those stay on `feat/dual-ingest-and-ab-demo`)

This doc explains **what exists today**, **what we want**, and **each layer we will change**, in beginner-friendly steps.  
We implement **one slice at a time** so you can review and understand before the next slice.

---

## 1. What the chat does today (no streaming)

```text
Browser                    Backend (:3001)              Agent (:8000)              Ollama
   |                            |                            |                       |
   |-- POST /api/chat --------->|                            |                       |
   |   { query }                |-- POST /ask -------------->|                       |
   |                            |                            |-- generate(prompt) -->|
   |                            |                            |<-- full answer text --|
   |                            |<-- JSON { answer, sources }-|                       |
   |<-- JSON { answer, ... } ---|                            |                       |
```

- The UI shows a **typing indicator** with fake phase labels (“searching Qdrant” → “synthesizing”).
- That indicator is **not** connected to real backend progress.
- The answer appears **all at once** when the JSON arrives.

Evidence in code (master):

- Frontend: `app-frontend/src/lib/api.ts` — `response.json()` (buffered)
- Frontend: `typing-indicator.tsx` — comments say unary, no token streaming
- Backend: `app-backend/src/server.ts` — `response.json(body)` after full agent reply
- Agent: `app/providers/ollama.py` — `client.generate(...)` returns the full string
- Agent: `app/agents/qa.py` — `get_llm().generate(prompt)` once

---

## 2. What we want (streaming)

```text
Browser                    Backend                     Agent                     Ollama
   |                            |                         |                          |
   |-- POST /api/chat/stream -->|                         |                          |
   |                            |-- POST /ask/stream ---->|                          |
   |                            |                         |-- generate(stream=True)->|
   |                            |                         |<-- token ... token -------|
   |<-- SSE: status retrieving -|<-- SSE events ----------|                          |
   |<-- SSE: status generating -|                         |                          |
   |<-- SSE: token "Hel" -------|                         |                          |
   |<-- SSE: token "lo" --------|                         |                          |
   |<-- SSE: done + sources ----|                         |                          |
```

**User-visible effect:** text types out token by token; optional real status (“Calling corpus tool…”) instead of fake timers.

---

## 3. SSE event contract (proposed)

We will use **Server-Sent Events** (`Content-Type: text/event-stream`).  
Each event is one JSON object on a `data:` line.

| `type` | When | Payload |
|--------|------|---------|
| `status` | Phase change | `{ "type":"status", "phase":"greeting"\|"retrieving"\|"generating"\|"tool" }` |
| `token` | Each text chunk from the LLM | `{ "type":"token", "text":"..." }` |
| `done` | Finished successfully | `{ "type":"done", "answer":"...", "sources":[...], "trace_id":"..." }` |
| `error` | Failure | `{ "type":"error", "message":"..." }` |

Notes:

- `done.answer` is the **full** final string (same as today’s JSON `answer`) so the client can reconcile.
- `sources` arrive on `done` (citations are known after retrieval+generation, not mid-token).
- Keep today’s **`POST /api/chat`** unary JSON working for a while (backward compatible). Add **`POST /api/chat/stream`** (or stream via Accept header — we pick stream route for clarity).

---

## 4. Layers we will change (order of slices)

| Slice | Where | What | Status |
|-------|--------|------|--------|
| **0** | Docs | This design file | **Done** |
| **1** | Agent provider | `generate_stream()` yields text chunks from Ollama | **Done** |
| **2** | Agent QA | Answers built via `generate_stream` + optional `on_token` | **Done** |
| **3** | Agent HTTP | `POST /ask/stream` SSE (Naive RAG tool body streams tokens) | **Done** |
| **4** | Backend | Proxy SSE `/api/chat/stream` | **Done** |
| **5** | Frontend | `askApiStream` + `useChat` append tokens; real status from events | **Done** |
| **6** | Tests | Hermetic tests each layer; one manual smoke checklist | Along the way / largely done |
| **6** | Tests | Hermetic tests each layer; one manual smoke checklist | Along the way |

### Important agentic reality

Streaming does **not** mean every Deep Agent thought streams to the UI on day one.

**Slice 1–5 target:** after the tool has retrieved context, **stream the answer tokens** from `qwen2.5:7b`.  
Status events can mark “retrieving” before generation starts.

Streaming the full agent “thinking” loop is a later enhancement.

---

## 5. Why a separate branch / worktree

| Branch | Purpose | Merge independently? |
|--------|---------|----------------------|
| `feat/dual-ingest-and-ab-demo` | Dual ingest + demo suite + demo HTML | Yes |
| `feat/token-streaming` | Issue #22 only | Yes |

Your dual-ingest work stays in the original folder (`ArXivRAG`).  
Streaming work happens in `ArXivRAG-streaming`.

```powershell
# Dual ingest / demo (existing)
cd C:\Users\visha\Downloads\ArXivRAG

# Token streaming (#22)
cd C:\Users\visha\Downloads\ArXivRAG-streaming
```

---

## 6. How to follow along

After each slice you should see:

1. A short note in [token-streaming-steps.md](../plans/2026-07-15-token-streaming-steps.md) (“what we changed / why / how to verify”)
2. Code + tests only for that slice
3. No dual-ingest files mixed in

---

## 7. Success criteria for #22

- [x] Asking a question in the UI shows answer text growing over time (Slice 5)
- [x] Sources still appear when the stream completes
- [x] Errors still surface (network / agent 502)
- [x] Old `POST /api/chat` still works (unary kept alongside stream)
- [x] Hermetic tests cover provider stream + frontend accumulation without live Ollama

---

## 8. Out of scope for this feature branch

- Dual ingest / demo A/B / judge suite
- Conversation memory into the Deep Agent
- Renaming summary-store “cache” flags
- Method A/B auto-routing in chat
