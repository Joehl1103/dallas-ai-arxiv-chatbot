# Your Place as the Application Developer

> **v1 scope note.** This document describes the **full target state**. For what
> we build *first*, see [`v1-scope-and-contract.md`](./v1-scope-and-contract.md):
> v1 is narrowed to three components — **ingest, ask, evaluate** — with ingest
> promoted to a user action, `/ask` grounded on explicit `document_ids`, and
> relations/gaps/voice/usage-API deferred. Read the boundary/ownership framing
> below as still true; read the endpoint list in §4 as the eventual surface,
> most of which is deferred in v1.

A working map of where *you* fit in the ArXiv RAG Multi-Agent project, written
to answer the exact questions you kept circling back to on the call: where the
boundary is between what you build and what your partner builds, what the API
contract looks like, and what data is persisted, by whom, and for how long.

> **TL;DR** — From your seat, the entire agentic backend is *just another
> upstream service you call over HTTP/JSON*, the same way a traditional app
> calls Stripe or a search API. You own a normal full-stack app (Next.js + its
> own backend + a relational DB). Your partner owns everything behind the
> FastAPI door. The whole project succeeds or fails on one thing the two of you
> define *together*: the **API contract**.

---

## 1. The one reframe that makes this click

You said it yourself on the call:

> "everything to the right of HTTP/JSON is the system that you're building,
> everything to the left is what I'm building."

That instinct is exactly right. Here is the mental upgrade:

**The agentic backend is not a mysterious new kind of backend you have to
understand internally. It is a black-box service.** You already know how to
consume a service — you send a request, you get a response. Whether the box
behind it is a CRUD controller hitting Postgres or a LangGraph of five LLM
agents hitting a vector DB *does not change your job*. It changes *their* job.

```
          YOUR WORLD (traditional full-stack)        │   PARTNER'S WORLD (agentic)
                                                      │
  ┌─────────────┐    ┌──────────────────────────┐    │   ┌────────────────────────┐
  │  Next.js    │    │  Your app backend        │    │   │  FastAPI service       │
  │  frontend   │◄──►│  (Next API routes or a   │◄───┼──►│  (orchestrator router) │
  │  (UI)       │    │   small Node/Python svc) │    │   │                        │
  └─────────────┘    │  - auth / sessions       │    │   │  LangGraph agents      │
                     │  - chat history          │    │   │  Qdrant (vectors)      │
                     │  - user settings         │    │   │  Redis (semantic cache)│
                     │  - usage/dashboards      │    │   │  Langfuse (tracing)    │
                     │           │              │    │   │  Ollama (models)       │
                     │           ▼              │    │   └────────────────────────┘
                     │     ┌───────────┐        │    │
                     │     │ Postgres  │        │    │        HTTP / JSON is the
                     │     │(relational)│       │    │        ONLY thing crossing
                     │     └───────────┘        │    │        this line.
                     └──────────────────────────┘    │
```

Everything that crosses the dashed line is HTTP/JSON. Nothing else. You never
touch Qdrant, Redis, Ollama, or LangGraph directly — those are your partner's
internal organs.

---

## 2. Who owns what

| Thing | Owner | Why it's theirs/yours |
|---|---|---|
| Next.js frontend (chat, voice UI, graph view, dashboards) | **You** | It's the app. |
| App backend (auth, sessions, chat history, settings, usage aggregation) | **You** | Standard full-stack concerns. |
| Postgres (relational DB) | **You** | User/session/app data. The part you already know cold. |
| The API contract (request/response shapes) | **Both** | This is the seam. Define it together, write it down, version it. |
| FastAPI service + endpoints | Partner | The "front door" to the agents. |
| LangGraph agents (router, retrieval, QA, relation, gap) | Partner | The reasoning engine. |
| Qdrant (vector store of paper chunks) | Partner | The agents' knowledge base, not user data. |
| Redis (semantic cache) | Partner | An optimization *inside* the agentic system. |
| Langfuse (observability/traces) | Partner | Produces the metrics; you may *render* them. |
| Ollama / embedding + LLM models | Partner | Model runtime. |
| Ingestion of papers into Qdrant | Partner | A backend/admin pipeline, not a user feature (for now). |

The healthy rule of thumb: **if it requires understanding how an LLM, embedding,
vector search, or agent graph works, it's your partner's. If it's "store this
row, show this screen, call this endpoint," it's yours.**

---

## 3. The data model — your single biggest open question, resolved

On the call you kept asking: *what's permanent, what's per-session, and who
persists it?* Here's the clean answer. There are **three separate stores**, with
**three different owners and purposes**. The trap is that the call used the word
"cache" for two different things. Untangle them:

### Store A — Postgres (relational) → **YOURS**
The traditional database you already understand. Holds:
- **Users & auth** (accounts, login, plan/tier).
- **Sessions & chat history** — every conversation, every message. *This* is
  what makes "open an old chat and it loads instantly" work. It is **not** the
  Redis cache; it is ordinary persisted rows you `SELECT` by `session_id`.
- **User settings / config** (e.g. a custom system prompt, preferences).
- **Usage records** — tokens/cost per request, so the user dashboard and admin
  dashboard can chart them.

**Permanent. App-owned. Per-user, per-session is modeled here as normal foreign
keys, exactly like any chat app you'd build.**

### Store B — Qdrant (vector DB) → PARTNER'S
Holds the **paper corpus**: each paper chunked, embedded, and stored as vectors
+ text + metadata. It is "permanent" in the sense the knowledge base persists,
but it is **not user data** and you never read/write it directly. When a user
asks a question, the agents search Qdrant; you just receive the answer.

### Store C — Redis (semantic cache) → PARTNER'S
This is the "cache" your partner means, and it is **not** the per-user session
context you were picturing. It's an internal speed optimization: if someone asks
a question semantically close to one already answered, the agents return the
cached LLM answer instead of recomputing it. It refreshes/expires periodically.
It exists to save money and latency and to produce a "cache-hit rate" metric for
the observability demo. **You do not depend on it for correctness.**

> The key correction to the call: **"load my old chat instantly" = Postgres
> (yours), not Redis.** Redis caching is an agent-side optimization living
> entirely behind the FastAPI door.

```
What's permanent?   Postgres (your user/session/app data) + Qdrant (the corpus)
What's ephemeral?   Redis (semantic cache, refreshes weekly-ish)
What's "context"?   The conversation, which YOU persist in Postgres and pass
                    back to the agent service on each turn (see §4).
```

---

## 4. The API contract — the seam you must nail

This is the most important thing you and your partner produce. The features
(relations, gaps, voice) all slot into this skeleton later. Agree on these
shapes early; everything else is downstream.

### The endpoints (partner exposes, you consume)

**v1 (built first — see [`v1-scope-and-contract.md`](./v1-scope-and-contract.md)):**
- `POST /ingest` — load papers into the vector store. **Now a user action** in
  v1 (two-step upload → ingest UX); each ingested PDF gets a stable
  `document_id` returned to you.
- `POST /ask` — the core chat turn: question in, cited answer out. **In v1 it
  takes `document_ids`** so grounding is explicit (see the request below).
- `POST /evaluate` — lightweight, sampled scoring of answers on groundedness,
  answer relevance, and correctness (0–1 each); also compares configurations.

**Deferred (target state, not in v1):**
- `POST /relations` — relationship graph data for the React Flow view.
- `POST /gaps` — gap-analysis report.
- `POST /voice` — audio in → STT → agents → answer (later phase).

### The chat turn — request you send
You own the context. The agent service is **stateless about your users**; you
hand it everything it needs each call.

```jsonc
// POST /ask
{
  "query": "What problem does DPR solve?",
  "document_ids": ["doc_abc", "doc_def"], // v1: the explicit grounding set (from ingest)
  "session_id": "sess_123",        // YOU generate & own this
  "user_id": "user_42",            // for their usage attribution
  "history": [                      // YOU pull this from Postgres and pass it in
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ],
  "options": { "stream": true }
}
```

### The chat turn — response they return
```jsonc
{
  "answer": "DPR replaces sparse retrieval with dense embeddings... [1][2]",
  "sources": [                      // you render these as expandable citations
    { "n": 1, "title": "DPR", "section": "Method", "text": "..." }
  ],
  "usage": { "input_tokens": 812, "output_tokens": 240, "cost_usd": 0.0 },
  "trace_id": "lf_abc123"          // Langfuse trace, for the observability panel
}
```

**Division of labor on a single turn:**
1. User types in your Next.js UI.
2. Your app backend authenticates, loads the session's `history` from Postgres.
3. Your backend `POST`s to the FastAPI `/ask` with query + history + user_id.
4. The agent graph runs (their black box) and returns answer + sources + usage.
5. Your backend **persists** the new user message and the assistant answer to
   Postgres, and **records** the `usage` row for dashboards.
6. Your frontend renders the answer + citations.

```
 User ──▶ Next.js UI ──▶ Your backend ──(load history)──▶ Postgres
                              │
                              ├──── POST /ask {query, history, user_id} ───▶ FastAPI/agents
                              │                                                   │
                              ◀──── {answer, sources, usage, trace_id} ──────────┘
                              │
                              ├──(save message + usage)──▶ Postgres
                              ▼
                         Next.js UI renders answer + citations
```

Note who owns "context": **you do.** The conversation memory the user sees is
your Postgres rows, replayed into each `/ask` call. The agents don't remember
your users between calls — and that's a feature, because it keeps their service
stateless and your data model in your control.

---

## 5. The two dashboards are *your* turf

Both the user view and the admin view are ordinary frontend + Postgres work — no
AI knowledge required:

- **User dashboard**: their chat history, their token usage vs. their plan, what
  searches they ran. All from Postgres rows you wrote in step 5 above.
- **Admin dashboard**: all users, their aggregate token usage, system activity.
  Same data, different query and access control.
- **Observability panel** (traces/latency/cache-hit/eval): this one straddles
  the line. The *data* comes from Langfuse (partner's), but *rendering* it with
  Recharts is yours. Easiest contract: the agent service exposes a small
  read endpoint (or you read Langfuse's API) and you chart the JSON.

The one metric worth wiring first is **token usage**, because it's the same
number that drives both dashboards and it comes free in every `/ask` response
(`usage` field). Persist it once, chart it twice.

---

## 6. Your concrete plan (sequenced)

Aligned with the 2-hour prototype in the plan doc, but scoped to *your* lane.
You can move on most of this without waiting on the agent internals — you just
need the contract stub.

**Phase 0 — agree the contract (do this with your partner first).**
- Pin down `/ask` request/response JSON (use §4 as the starting draft).
- Decide: does your Next.js call FastAPI directly, or through your own backend?
  *Recommendation: through your own backend* (Next.js API routes or a thin
  service), so auth, history, and persistence stay on your side of the line and
  the agent service never touches your DB.
- Ask your partner to put up a **mock `/ask`** that returns canned JSON so you
  can build the whole UI before the agents are real.

**Phase 1 — the prototype slice (your half).**
- Next.js chat page: input, answer area, collapsible citation list, loading
  state. (Step 5 of the plan's learning path.)
- Wire it to the mock `/ask`. End-to-end UI works against fake data.

**Phase 2 — make it a real app.**
- Add your backend layer + Postgres: users/auth, sessions, messages.
- Implement the load-history → call-`/ask` → save-message flow (§4).
- "Open old chat loads instantly" now works — from Postgres, not magic.

**Phase 3 — dashboards.**
- Persist the `usage` from each `/ask`. Build user + admin dashboards on it.
- Token usage chart first; add more metrics as they prove useful.

**Phase 4 — the visual features slot in.**
- Relation graph view (React Flow) fed by `POST /relations`.
- Gap report view fed by `POST /gaps`.
- Voice UI (push-to-talk) against `POST /voice`.

**What you can safely ignore for now:** how retrieval, embeddings, LangGraph
routing, Qdrant, and the semantic cache work internally. Learn them later out of
curiosity — but they are not blockers for shipping your half.

---

## 7. The mindset shift, in one line

A traditional backend is *one* database behind *one* API. This system is a
normal app of yours sitting in front of a **second, intelligent service** that
has its *own* private stores. You don't absorb their complexity — you **contain**
it behind a contract. Get the contract right and your side stays the
comfortable, familiar full-stack work you already know how to do well.
