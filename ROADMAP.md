# Roadmap

The front door for in-flight, multi-PR features. Each **epic** below is a feature
too large to land in one PR; its section tracks the ordered slices, their live
status, and the decisions that shaped them.

For the broader product roadmap (session memory, eval-as-API, tool belt,
production shapes), see [`docs/demo/future-roadmap.md`](docs/demo/future-roadmap.md).
This file tracks *execution* of active epics; that one tracks *product direction*.

> **Convention (precedent for future epics):** one epic = one GitHub Epic issue
> with native sub-issues (the ordered slice PRs) + one section here holding the
> dependency graph, slice status table, and a decisions log. Update the status
> table in the same PR that changes a slice's state.

---

## Active epic: Token streaming (SSE) — [#22](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/22)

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

## Index

- Product roadmap (direction, not execution): [`docs/demo/future-roadmap.md`](docs/demo/future-roadmap.md)
- Open epics & issues: `gh issue list`
- Project freeze/demo timeline: [#47](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/47)
