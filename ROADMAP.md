# Roadmap

The single front door for where this project is going. Two things live here:

1. **Epics** — features too large to land in one PR. Each has a section below with
   its scope, its issues, and (once sliced) its ordered PRs and decisions log.
2. **Direction** — the product shape beyond the current epics: what's built, what's
   next, and what the "supporting paths" look like in production.

Not everything is an epic. Most issues are standalone work and carry no epic tag —
their service label (`frontend`, `backend`, `agent-service`, `integration`) already
says what they touch. Reach for an epic only when a feature genuinely spans multiple
PRs and needs an ordering decision.

> **Convention:** one epic = one `epic` value on [Project #18](https://github.com/users/Joehl1103/projects/18)
> + one section here. A *sliced* epic also has a GitHub Epic issue with native
> sub-issues (the ordered slice PRs), a dependency graph, and a decisions log —
> see Token streaming below for the reference shape. Update an epic's status table
> in the same PR that changes a slice's state.

Models today: embed `nomic-embed-text` · answer `qwen2.5:7b` · judge `llama3.1:8b`.

---

## Epics

| Epic | Issues | State |
|------|--------|-------|
| [Token streaming (SSE)](#epic-token-streaming-sse) | [#22](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/22) + #91 #93 #92 #94 | **Sliced**, not started |
| [Identity & persistence](#epic-identity-persistence) | #26 #28 #31 #69 #70 #71 #72 #78 | Not sliced |
| [Corpus & ingest](#epic-corpus-ingest) | #32 #86 #87 | Not sliced |
| [Production readiness](#epic-production-readiness) | #38 | Not sliced |

---

## Epic: Token streaming (SSE)

**Issue:** [#22](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/22)

Stream the assistant's answer token-by-token instead of returning one buffered
JSON object. **`POST /ask` becomes streaming-only** — the unary JSON path is
removed everywhere, not kept as a fallback.

**Supersedes [PR #79](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/pull/79)**,
which bundled all three service layers into one branch. That work is re-sliced
per service below; #79's diff is the source material.

### Slice order & status

Built outside-in (TDD): the integration contract is written first as the frozen
spec, then each service layer is implemented back-to-front to satisfy it.

| # | Slice | Layer | Verifies | Status |
|---|-------|-------|----------|--------|
| [#91](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/91) | Streaming integration contract | `test/integration/` | fake agent emits SSE; `chat-contract` drives `/api/chat/stream` | ☐ Not started |
| [#93](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/93) | `/ask` SSE-only, drop `/ask/unary` | agent-service | `make test` (pytest) | ☐ Not started |
| [#92](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/92) | Drop unary `ask()` / `/api/chat` | app-backend | `npm test` + **integration contract goes green** | ☐ Not started |
| [#94](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/94) | Drop `askApi`, stream by default | app-frontend | `npm test` + build | ☐ Not started |

Status key: ☐ not started · ◐ in progress · ☑ merged to base.

### Dependency flow

```mermaid
flowchart LR
    PR0["#91 · integration contract<br/>(red until #92)"] --> PR1["#93 · agent SSE-only"]
    PR1 --> PR2["#92 · backend drops unary<br/>(contract turns green)"]
    PR2 --> PR3["#94 · frontend drops askApi"]
    PR3 --> base["feature/22-streaming"]
    PR0 --> base
    PR1 --> base
    PR2 --> base
    base -.->|post-demo, all green| master
```

### Branching

All slice PRs target the long-lived integration branch **`feature/22-streaming`**,
not `master`. This keeps `master` frozen and green through the **Jul 18 demo**
(feature freeze **Jul 16**, see [#47](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/47))
and confines PR0's intentionally-red contract to the base branch. Once the whole
chain is green on the base, `feature/22-streaming` → `master` as one merge.

### Decisions log

- **Streaming-only, no unary fallback.** `/ask` has one behavior. Removing the
  unary path (agent `/ask/unary`, backend `ask()`/`/api/chat`, frontend `askApi`)
  is a deletion, not a rewrite — no dead-compat shims.
- **Contract-first (TDD).** PR0 encodes the end-state SSE contract as a failing
  integration test; it is the executable spec PR2 must satisfy.
- **Back-to-front slice order.** agent → backend → frontend, matching the
  dependency direction (each layer consumes the one below it).
- **Integration branch during freeze.** Slices merge to `feature/22-streaming`,
  not `master`, so the freeze is respected and master's CI never carries the
  red contract.
- **`/ask/sentence-window` (Method B) unchanged.** It is independent of the chat
  path and keeps its unary shape.

---

## Epic: Identity & persistence

Make the app know *who you are* and *remember what you asked*. Today it does
neither, despite the database being in place.

**The gap, concretely:** `POST /api/chat` writes every exchange to Postgres via
`ExchangeStore.create()`. The store also implements `get()` and `list()` — and
**nothing ever calls them**. There is no backend read route for stored
conversations, so `useChat` keeps history only in React state and sends it along
with each request. Refresh the page and the conversation is gone, even though the
rows are sitting in Postgres. Separately, `useChat` hardcodes `user_id: "anon"`,
so every exchange is attributed to one shared pseudo-user.

So [#16](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/16) built the
write path; this epic builds the **read path and the identity behind it**.

### Issues

| # | Slice | Layer |
|---|-------|-------|
| [#78](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/78) | Prisma migrations never applied to dev Postgres (P2021) — **blocks everything below** | infra |
| [#26](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/26) | Stub login page (username-only) | frontend |
| [#28](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/28) | `POST /api/login` find-or-create + accept `user_id` | backend |
| [#70](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/70) | Send the real `user_id` (replace hardcoded `"anon"`) | frontend |
| [#31](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/31) | Session-resume endpoints, `user_papers`, migrate summary store | backend + agent |
| [#71](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/71) | Session history + resume sidebar | frontend |
| [#72](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/72) | "My papers" view | frontend |
| [#69](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/69) | Schema hardening: indexes + timestamp consistency | backend |

### Ordering

Not yet sliced into PRs, but the dependency chain is already known:

```mermaid
flowchart LR
    I78["#78 · migrations run"] --> I26["#26 · login page"]
    I26 --> I28["#28 · /api/login + user_id"]
    I28 --> I70["#70 · send real user_id"]
    I70 --> I31["#31 · session endpoints"]
    I31 --> I71["#71 · resume sidebar"]
    I31 --> I72["#72 · my papers"]
    I27["#27 · retrieval scope<br/>(decision, standalone)"] -.->|shapes| I72
```

`#69` is migration-only and can land any time after `#78`.

**Open question feeding this epic:** [#27](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/27)
(retrieval scope — global corpus vs. per-user papers) is a *decision*, not a slice,
so it carries no epic tag. But it determines whether "my papers" (#72) is a UI
listing or a real retrieval boundary. Resolve it before starting #72.

---

## Epic: Corpus & ingest

What papers exist, how they get in, and whether the UI tells the truth about it.

### Issues

| # | Slice | Notes |
|---|-------|-------|
| [#32](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/32) | Define the paper listing + ingestion structure | **Decision-shaped**; settles the ar5iv-HTML-long-term shape and what "available to ingest" means |
| [#86](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/86) | Sources page reflects only ingested papers + ingest trigger + clear empty-corpus message | In flight — PR [#90](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/pull/90) |
| [#87](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/87) | Productionize dual ingest as a background job | Post-#52; `POST /ingest` returns a job id instead of blocking |

**Decision first.** #32 settles the shape; #86 fixes the immediate UI honesty
problem; #87 is the production form. #86 does not need to wait on #32.

Delivered here already: dual ingest ([#52](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/52),
PR #82) — `POST /ingest` fills `papers` + `papers_sentence_window` together — and
live corpus metadata ([#65](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/65), PR #68).

---

## Epic: Production readiness

**Issue:** [#38](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/38) ·
**In flight:** PR [#95](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/pull/95) (sketches the path)

Chat currently requires an operator to keep **Ollama** alive on the host with
`qwen2.5:7b` + `nomic-embed-text` pulled — every chat turn and every ingest reaches
`OLLAMA_BASE_URL` (under Compose, `host.docker.internal`). There is no hosted or
managed LLM path, so a real deployment can't serve chat without that babysitting.

Two parts, per the issue (which consolidated the old #40):

1. **Error surfacing** — an unreachable provider should produce a clear, actionable
   message end-to-end. Today it's swallowed into an opaque 500 and the chat shows a
   generic "Something went wrong. Retry" with no cause.
2. **Production readiness** — remove the hard dependency on a developer's local Ollama.

Single-issue for now; slice it when the hosted-inference approach is chosen.

---

## Direction

Beyond the four epics — what's built, what's next, and the honest gaps.

### Scoreboard

| Area | Status | Notes |
|------|--------|-------|
| Agentic `POST /ask` | **Built** | Deep Agent + tool `answer_corpus_question` → Naive RAG |
| Dual ingest | **Built** | PR #82 — `POST /ingest` fills `papers` + `papers_sentence_window` |
| A/B + LLM-as-a-judge (demo suite) | **Built** | PR #83 — offline tooling only, not a chat entrypoint |
| Demo deck (`docs/demo/`) | **Built** | PR #83 — `demo-ab-unified.html` |
| Chat UI (inline citations, docked source panel) | **Built** | PR #85 (#73) |
| Summary store | **Built** | SQLite for `POST /summary` (a DB read, not a "cache") |
| Corpus metadata | **Built** | In-memory reuse for `GET /corpus` (PR #68) |
| Chat write-persistence | **Built** | Postgres via Prisma (#16) — **write-only, see Identity & persistence** |
| Chat read-persistence / resume | **Not built** | No read route exists; `get()`/`list()` are dead code |
| Token streaming | **Epic, sliced** | See Token streaming above |
| Session / conversation memory | **Not built** | Graph gets a single user message per turn |
| Eval as product API | **Not built** | Script only (promote later) |
| Multi-tool agent | **Not built** | One corpus QA tool |
| Hosted inference | **Not built** | See Production readiness above |

### Next (high value, not yet epics)

**Session memory into the Deep Agent.** Pass recent thread messages into
`graph.invoke`, not only the latest user string. Makes follow-ups ("compare that to
RAG") work without pretending the model remembers. Pairs naturally with Identity &
persistence, which is what makes the thread durable in the first place.

**Eval as an admin/CI path.** Promote `compare_ask_paths` → an authenticated
`POST /evaluate/compare` or a CI job. Still not on the hot chat path.

**Honest naming for the summary store.** In API and metrics, prefer
`from_store` / `store_hit` over "cache" language — it's a DB read, and calling it a
cache invites wrong assumptions about invalidation.

### Later

| Item | Why |
|------|-----|
| Richer tool belt | e.g. `summarize_paper` (hits the summary store), `list_corpus` — feels more agentic |
| Wire `arxiv_id` / `k` into the tool | Retrieval scope (#27) |

### Stretch

- Optional agent choice of Naive RAG vs sentence-window **after** more eval evidence
  (do not hardcode "B wins")
- Answer memoization (short TTL, exact key) — separate from `/summary`, default off
  for demos
- Paper relationship graph / deeper analytics

### Production shape of "supporting paths"

| Path | Today | Production shape |
|------|-------|------------------|
| Dual ingest | Sync `POST /ingest` | Queue / worker job (#87) |
| A/B + judge | Manual script | CI or admin batch |
| `/summary`, `/corpus` | Sync APIs | Stay APIs (+ store); optional precompute job |
| Chat `/ask` | Agentic sync JSON | Agentic **streaming** (#22) |

---

## Index

- Open epics & issues: `gh issue list` · [Project #18](https://github.com/users/Joehl1103/projects/18) (filter by the `epic` field)
- Project freeze/demo timeline: [#47](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/47)
- Architecture: [`docs/demo/agent-service-architecture.md`](docs/demo/agent-service-architecture.md)
- Demo deck: [`docs/demo/demo-ab-unified.html`](docs/demo/demo-ab-unified.html)
