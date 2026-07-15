# Token streaming (#22) — step log

Read this after each slice. Newest entry at the top.

---

## Slice 7 — Option A: Deep Agent on `/ask/stream`

**Date:** 2026-07-15  
**Branch:** `feat/token-streaming`  
**Worktree:** `C:\Users\visha\Downloads\ArXivRAG-streaming`

### What changed

Chat stream path is now the same agentic door as unary `/ask`:

```text
/ask/stream → agent decide → answer_corpus_question (Naive RAG tool)
            → SSE: deciding → retrieving → generating → token* → done
```

| File | Change |
|------|--------|
| `agentic_rag/stream_bridge.py` | Emitter so the tool can push SSE events while the graph runs |
| `agentic_rag/tools/corpus_qa.py` | When streaming, use `iter_answer_question_events` and forward tokens |
| `agentic_rag/invoke.py` | `iter_ask_via_graph_events` (graph in a worker thread + event queue) |
| `app/main.py` | `/ask/stream` uses `iter_ask_via_graph_events` |
| `agentic_rag/agent.py` | `create_agent` with **only** `answer_corpus_question` (no Deep Agent filesystem builtins — local 7B was calling `grep` instead of the corpus tool) |

Unary `POST /ask` uses the same graph.

---

## Slice 5 — Frontend: live tokens in the chat bubble

**Date:** 2026-07-15  
**Branch:** `feat/token-streaming`  
**Worktree:** `C:\Users\visha\Downloads\ArXivRAG-streaming`

### What we changed (and why)

| File | Change | Why |
|------|--------|-----|
| `app-frontend/src/lib/sse.ts` | `consumeSseBuffer` | Parse SSE `data:` JSON as bytes arrive |
| `app-frontend/src/lib/api.ts` | Added `askApiStream()` | POST `/api/chat/stream` + handler callbacks |
| `app-frontend/src/hooks/use-chat.ts` | Uses `askApiStream` | Append tokens → `status: "streaming"` → `done` |
| `app-frontend/src/lib/types.ts` | Added `streaming` status + `streamPhase` | UI can show growing text vs typing indicator |
| `assistant-bubble` | pending → indicator; else show content | Streaming text visible while generating |
| tests | use-chat, api, sse, chat-contract | Prove tokens accumulate end-to-end |

### What you see in the UI

1. Send a question → typing indicator (`pending`)
2. First tokens arrive → indicator goes away; answer text grows (`streaming`)
3. Stream finishes → sources appear; status `done`

### Mental model

```text
useChat → askApiStream → Backend /api/chat/stream → Agent /ask/stream
              ↑
         onToken("Hel") onToken("lo") onDone / onMeta
              ↑
         patchMessage content += token
```

### How to verify (tests)

```powershell
cd C:\Users\visha\Downloads\ArXivRAG-streaming\app-frontend
npm test -- --run src/hooks/use-chat.test.ts src/lib/sse.test.ts src/lib/api.test.ts src/lib/chat-contract.integration.test.ts
```

### How to try live (full stack from this worktree)

1. Start Ollama + agent (`uvicorn` from streaming `agent-service`)
2. Start backend from streaming `app-backend` (`npm run dev`)
3. Start frontend from streaming `app-frontend` (`npm run dev`)
4. Ask a question — text should type out

**Important:** use the **streaming worktree** services, not the dual-ingest folder, or you will hit old unary `/api/chat`.

### What is still separate

- Dual ingest / demo deck → `feat/dual-ingest-and-ab-demo` in `ArXivRAG`
- This feature → `feat/token-streaming` in `ArXivRAG-streaming`

### Optional follow-ups (not required for #22 demo)

- Show live `streamPhase` (“retrieving” / “generating”) in the indicator
- Stream Deep Agent decide-step (today stream is Naive RAG tool body)
- Remove unused unary `askApi` from chat path entirely

---

## Slice 4 — Backend proxies SSE: `POST /api/chat/stream`

**Date:** 2026-07-15  
**Branch:** `feat/token-streaming`  
**Worktree:** `C:\Users\visha\Downloads\ArXivRAG-streaming`

### What we changed (and why)

| File | Change | Why |
|------|--------|-----|
| `app-backend/src/agent-client.ts` | Added `askStream()` → `POST /ask/stream` | Single place that knows the agent stream URL |
| `app-backend/src/sse.ts` | `findLastDoneEvent` / `formatSse` | Parse `done` while proxying; append `meta` |
| `app-backend/src/server.ts` | `POST /api/chat/stream` | Browser talks to backend; backend pipes agent SSE |
| tests | `sse.test.ts`, client + server stream tests | Hermetic contract |

### What the browser will see (after Slice 5 wires UI)

```text
Browser --POST /api/chat/stream--> Backend --POST /ask/stream--> Agent
Browser <----- SSE bytes --------- Backend <----- SSE bytes ------- Agent
                                   (+ meta with trace_id after done)
```

Extra event from backend (not from agent):

```text
data: {"type":"meta","trace_id":"...","sources":[...],"usage":{...}}
```

### What did **not** change

- Frontend still uses unary `POST /api/chat` (Slice 5)
- Unary `POST /api/chat` still works
- Dual-ingest branch still separate

### How to verify

```powershell
cd C:\Users\visha\Downloads\ArXivRAG-streaming\app-backend
npm test -- --run src/sse.test.ts src/agent-client.test.ts src/server.test.ts
```

Expect: all pass (34 tests in those files).

### Live smoke (optional)

With agent on :8000 and backend on :3001 **from this worktree**:

```powershell
curl -N -X POST http://localhost:3001/api/chat/stream -H "Content-Type: application/json" -d "{\"query\":\"How is DPR trained?\"}"
```

### Next slice

**Slice 5:** Frontend `askApiStream` + `useChat` append tokens live in the bubble.

---

## Slice 3 — Agent HTTP: `POST /ask/stream` (SSE)

**Date:** 2026-07-15  
**Branch:** `feat/token-streaming`  
**Worktree:** `C:\Users\visha\Downloads\ArXivRAG-streaming`

### What we changed (and why)

| File | Change | Why |
|------|--------|-----|
| `app/agents/qa.py` | Added `iter_answer_question_events()` | Yields `status` → `token*` → `done` dicts while answering |
| `app/main.py` | Added `POST /ask/stream` | Wraps those events as SSE (`text/event-stream`) |
| `agentic_rag/invoke.py` | Exported `GREETING_ANSWER` | Same greeting text as unary `/ask` |
| `tests/test_ask_stream.py` | Hermetic SSE parsing tests | Greeting, tokens+done, Gate 2 no tokens |

### Event shapes (what the browser will eventually read)

```text
data: {"type":"status","phase":"retrieving"}

data: {"type":"status","phase":"generating"}

data: {"type":"token","text":"Hel"}

data: {"type":"token","text":"lo"}

data: {"type":"done","answer":"Hello","sources":[...]}
```

### Honest scope (read this)

| Path | Behavior |
|------|----------|
| `POST /ask` | Still **Deep Agent** (unary JSON) — unchanged |
| `POST /ask/stream` | Gate 1 + **Naive RAG tool body** streaming (retrieve → tokens) |

Deep Agent “decide to call tool” is **not** inside the stream yet. Stream exposes the same retrieve/generate work the tool does. Full agentic+stream can come later.

### How to verify (tests)

```powershell
cd C:\Users\visha\Downloads\ArXivRAG-streaming\agent-service
& C:\Users\visha\Downloads\ArXivRAG\agent-service\.venv\Scripts\python.exe -m pytest tests/test_ask_stream.py -q
```

### How to try live (optional, needs Ollama + ingested papers)

```powershell
# agent must be running on :8000 from the streaming worktree
curl -N -X POST http://localhost:8000/ask/stream -H "Content-Type: application/json" -d "{\"query\":\"How is DPR trained?\"}"
```

### What did **not** change

- Backend Express still has no stream proxy
- Frontend still uses unary `/api/chat`
- Dual-ingest branch still separate

### Next slice

**Slice 4:** Backend `POST /api/chat/stream` proxies agent SSE to the browser.

---

## Slice 2 — QA builds answers from streamed tokens

**Date:** 2026-07-15  
**Branch:** `feat/token-streaming`  
**Worktree:** `C:\Users\visha\Downloads\ArXivRAG-streaming`

### What we changed (and why)

| File | Change | Why |
|------|--------|-----|
| `agent-service/app/agents/qa.py` | Added `_generate_answer()` that calls `generate_stream()`, joins pieces, optional `on_token` | One path for today’s JSON `/ask` and tomorrow’s SSE |
| same | `answer_question` / `answer_question_sentence_window` take optional `on_token=` | Callback hook for later HTTP streaming without changing return type |
| `tests/test_qa_stream_tokens.py` | New hermetic tests | Proves join + callback + Gate 2 still skips LLM |

Also cleaned `qa.py` formatting (it had been saved with a blank line between almost every line).

### Mental model

```text
retrieve → Gate 2 → build prompt
                 ↓
        generate_stream() ──piece──► on_token? (optional)
                 ↓
        join pieces → AskResult.answer  (same shape as before)
```

**Important:** Chat UI still does **not** stream. `/ask` still returns one JSON body.  
We only changed *how* the answer string is produced inside the agent.

### How to verify

```powershell
cd C:\Users\visha\Downloads\ArXivRAG-streaming\agent-service
& C:\Users\visha\Downloads\ArXivRAG\agent-service\.venv\Scripts\python.exe -m pytest tests/test_qa_stream_tokens.py tests/test_ask_flow.py tests/test_generate_stream.py -q
```

Expect: all pass.

### What you should understand

1. `on_token` is like a doorbell for each word/piece — nobody is listening over HTTP yet.
2. Existing `POST /ask` callers are unchanged: they still get `AskResult`.
3. Next slice (#3) will add `POST /ask/stream` that *is* that listener (SSE).

### Next slice

**Slice 3:** Agent HTTP SSE endpoint — emit `status` / `token` / `done` events.

---

## Slice 1 — Provider can yield tokens (still no UI)

**Date:** 2026-07-15  
**Branch:** `feat/token-streaming`  
**Worktree:** `C:\Users\visha\Downloads\ArXivRAG-streaming`

### What we changed (and why)

| File | Change | Why |
|------|--------|-----|
| `agent-service/app/providers/base.py` | Added `generate_stream()` to the LLM protocol | Declares that every LLM provider should support streaming |
| `agent-service/app/providers/ollama.py` | Implemented `generate_stream()` via Ollama `stream=True` | Lowest layer that produces tokens |
| `agent-service/tests/conftest.py` | `FakeLLM.generate_stream()` | Hermetic tests stay compatible |
| `agent-service/tests/test_generate_stream.py` | New hermetic tests | Skip blank chunks; join pieces |

### How to verify

```powershell
cd C:\Users\visha\Downloads\ArXivRAG-streaming\agent-service
& C:\Users\visha\Downloads\ArXivRAG\agent-service\.venv\Scripts\python.exe -m pytest tests/test_generate_stream.py -q
```

---

## Slice 0 — Design only

See [2026-07-15-token-streaming-design.md](../specs/2026-07-15-token-streaming-design.md).
