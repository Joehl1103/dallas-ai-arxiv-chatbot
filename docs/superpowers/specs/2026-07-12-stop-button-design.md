# Stop button in chat — design (#50)

## Problem

A chat message triggers a full multi-turn agent run with no way to stop it. The
user is stuck watching a pending bubble until the agent finishes every turn.

## Constraint that shapes the design

The pipeline is **unary and blocking at every hop** — one `await` on a whole
response, no streaming (streaming is separate, #22). The agent's graph run is a
single blocking call over a full multi-turn loop with no cancellation. So a
naive "abort the browser fetch" stop would abandon the user's wait while the
backend and agent keep burning compute to completion. We want an **honest**
stop: the signal propagates end-to-end and the agent actually halts.

## Mechanism: propagate a client disconnect end-to-end

We reuse HTTP's native cancellation — a **client disconnect** — rather than
inventing a `/cancel` endpoint or request IDs. Each hop turns "the caller hung
up" into "abort my downstream call," and the agent cancels its graph run
cooperatively.

```text
Frontend                 Backend                    Agent service
────────                 ───────                    ─────────────
AbortController          response.on('close')       async /ask + Request
  .abort()      ──▶      fires (and !writableEnded)  is_disconnected() poll
(fetch cancels)          ──▶  abort the         ──▶  → cancel graph.ainvoke() task
                          fetch to /ask               → CancelledError at next
                                                       turn boundary (cooperative)
```

## Per-service changes

### Frontend (`app-frontend/`)

- **`use-chat.ts`** owns an `AbortController` in a ref. `runSend()` creates a
  fresh controller per send and passes `controller.signal` into `askApi`. A new
  `stop()` is exposed from `useChat`.
- **`stop()` = "undo the send"** (per product decision "revert to the pre-go
  stage"):
  - abort the controller (cancels the fetch),
  - remove **both** the user's message bubble and the pending assistant bubble,
  - restore the original query text into the composer draft,
  - clear `isSending`.
  - Nothing is persisted for the stopped exchange.
- **`api.ts`** already accepts a dead `signal?: AbortSignal` param and forwards
  it to `fetch` — we just start supplying it. An `AbortError` from a
  user-initiated stop is swallowed (not shown as an error/Retry state).
- **`composer.tsx`** toggles the send arrow to a **stop button** whenever
  `isSending` is true (the state is already plumbed in via
  `chat-page/index.tsx`).

### Backend (`app-backend/`)

- **`server.ts` / `handleChat`**: register `response.on('close')` (not
  `request.on('close')` — the request stream's `'close'` event fires as soon
  as the body finishes arriving, long before a disconnect). Guarded by
  `!response.writableEnded` so it only fires for an early disconnect, not a
  normal completed response. If the client disconnects before the response is
  sent, abort an `AbortController` whose signal is threaded into
  `agentClient.ask(...)`.
- **`agent-client.ts`**: `post()` / `ask()` accept an optional external
  `AbortSignal` and **compose it with the existing `AbortSignal.timeout(...)`**
  (via `AbortSignal.any([...])` or equivalent) so either the 120s timeout or a
  client disconnect aborts the fetch to `/ask`. A disconnect-aborted call is not
  turned into a user-facing 5xx — the client is already gone.

### Agent service (`agent-service/`)

This is the subtle hop. Today `/ask` is a sync `def`, so `graph.invoke(...)`
runs the whole multi-turn loop on a threadpool thread that **cannot be
interrupted from outside**. The route must go async.

1. **`/ask` becomes `async def ask(request: AskRequest, http_request: Request)`.**
   `AskRequest` (the validated body) is unchanged; `http_request` is injected by
   FastAPI purely so we can call `http_request.is_disconnected()`.

2. **`ask_via_graph` becomes `async` and runs the graph as a cancellable task,
   raced against a disconnect poll.** The greeting gate stays at the top
   (returns instantly, nothing to cancel). The graph run changes to:

   ```python
   graph_task = asyncio.create_task(
       graph.ainvoke({"messages": [{"role": "user", "content": query}]})
   )
   while not graph_task.done():
       if await http_request.is_disconnected():
           graph_task.cancel()
           raise AskCancelledError()
       await asyncio.sleep(0.1)   # yield; poll ~10x/sec
   state = await graph_task
   ```

3. **Cancellation is cooperative between turns.** `graph.ainvoke` is a LangGraph
   `Pregel` run executed as a sequence of super-steps (turns) with checkpointing
   between them. `graph_task.cancel()` raises `CancelledError` at the graph
   coroutine's next `await` point — i.e. the next turn boundary. If the agent is
   mid-turn (waiting on an Ollama LLM/RAG call), that one call finishes first,
   then the loop unwinds. We do **not** hard-kill mid-token. Worst case is one
   extra turn of latency before it halts — acceptable and documented.

4. **Clean HTTP mapping.** `ask_via_graph` catches the cancel and raises a small
   domain error (mirrors the existing `AgentSkippedRagError` pattern):

   ```python
   class AskCancelledError(RuntimeError):
       """Client disconnected before the agent finished; run was cancelled."""
   ```

   `main.py` maps it to **`499 Client Closed Request`** so logs/metrics can tell
   "user stopped" apart from "agent failed" (which stays a 502). The backend
   never reads this body — it aborted the fetch itself.

## Implementation-time verification (not assumed)

Before building the route on top of it, confirm with a tiny scratch run that
`create_deep_agent(...)` returns a graph exposing `.ainvoke` and that
`task.cancel()` unwinds cleanly. It should — it is a standard `Pregel` graph and
`langchain>=0.3` guarantees `ainvoke`. Fallback if not:
`asyncio.to_thread(graph.invoke, ...)`, but that reintroduces the un-killable
last turn, so `.ainvoke` is strongly preferred.

## Known limitation

Cancellation is cooperative **between turns** — an in-flight LLM/tool call
finishes before the loop stops. There is no mid-token kill until token streaming
(#22) lands.

## Out of scope

- Token-level / mid-stream cancellation (needs streaming, #22).
- A dedicated `/cancel` endpoint or request-ID registry (we use HTTP disconnect).
- Preserving a partial answer (none exists in a unary pipeline).

## Acceptance criteria

See issue #50.
