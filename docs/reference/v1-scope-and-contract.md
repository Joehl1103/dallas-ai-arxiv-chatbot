# v1 Scope & Contract — Narrow RAG Pipeline

> **Status:** proposed (this is the current design intent for v1)
> **Supersedes for v1:** the full-platform framing in
> [`two-sided-architecture.md`](./two-sided-architecture.md) and
> [`application-developer-role.md`](./application-developer-role.md), which
> remain valid as the **target state** we grow *toward*, not the thing we build
> first.

This document records the scope decision reached with the LLM-engine partner:
**build a narrow, pragmatic RAG pipeline first — three components only.** It
freezes what v1 is, what it explicitly is not, and the API contract the two
sides code against.

---

## 1. The decision in one paragraph

Instead of building the full two-sided platform at once (multi-agent graph,
relations, gaps, voice, a graph database, dashboards, and a usage API), v1
converges on **three core components: `ingest`, `ask`, and `evaluate`.** The
graph layer (Neo4j) and the broader API surface are **intentionally deferred**
until the core loop — put papers in, ask grounded questions, measure answer
quality — works end to end. The product's differentiation is **grounded, cited
answers**, and we measure that directly.

```
        v1 = the smallest loop that proves the differentiation

   ┌──────────┐        ┌────────┐        ┌─────────────┐
   │  ingest  │ ─────▶ │  ask   │ ─────▶ │  evaluate   │
   │ PDF → id │        │ grounded│       │ groundedness│
   │ + chunks │        │ + cited │       │ relevance   │
   └──────────┘        └────────┘        │ correctness │
        ▲                   │            └─────────────┘
        │                   │ constrained to selected document_ids
   two-step UX         explicit doc selection
   (upload → Done)
```

## 2. In scope (v1)

| Component | What it does | Why it's in v1 |
|---|---|---|
| **Ingest** | Upload PDFs, then ingest each into the vector store. Every ingested PDF gets a **stable `document_id`** and stored metadata. | Nothing else works without a corpus. The stable ID is the hook `ask` grounds against. |
| **Ask** | A grounded, cited answer to a question, **constrained to one or more caller-selected `document_ids`**. | This is the product. Grounding must be explicit, not implicit. |
| **Evaluate** | Lightweight, sampled scoring of answers on **groundedness, answer relevance, correctness** (0–1 each). Supports comparing configurations. | The differentiation is answer *quality*, so quality has to be observable — beyond retrieval hit-rate. |

## 3. Deferred (NOT in v1)

Captured so it isn't lost — these stay in the target-state docs and slot back in
later against the same contract skeleton.

- **Graph layer / Neo4j** — the whole relation-graph substrate.
- **`POST /relations`** — cross-paper relationship graph (React Flow view).
- **`POST /gaps`** — gap-analysis report.
- **`POST /voice`** — audio in → STT → agents → TTS.
- **Usage / metrics API** — the read endpoint(s) backing user/admin dashboards.
- **Multi-agent routing as a user-visible surface** — v1 may run a single
  retrieval→QA path internally; the router/relation/gap agents are deferred.

The rule of thumb for v1: *if it isn't ingest, ask, or evaluate, it waits.*

---

## 4. The v1 API contract

Three endpoints. The partner exposes them; the app consumes them over
HTTP/JSON. This is the seam — pin these shapes before parallel work goes deep.

### 4.1 `POST /ingest` — now a first-class user action

In the target-state docs, ingest was an admin/backend-only pipeline. **In v1 it
is a user action**, driven by the two-step UX in §5. Ingesting a file returns a
**stable `document_id`** the caller keeps and later passes into `ask`.

```jsonc
// POST /ingest  (multipart or pre-uploaded file references — see §5)
{
  "files": [
    { "upload_id": "up_abc", "filename": "dpr.pdf" },
    { "upload_id": "up_def", "filename": "colbert.pdf" }
  ]
}
```

```jsonc
// 200 — one record per ingested document
{
  "documents": [
    {
      "document_id": "doc_abc",     // STABLE — passed into /ask later
      "filename": "dpr.pdf",
      "title": "Dense Passage Retrieval for Open-Domain QA",
      "arxiv_id": "2004.04906",     // best-effort; null if not detected
      "num_pages": 19,
      "num_chunks": 142,
      "chunking": "section-800-100", // the single v1 strategy (see §6)
      "status": "ready",             // uploaded | ingesting | ready | failed
      "created_at": "2026-07-03T00:00:00Z"
    }
  ]
}
```

**Ingest metadata contract (stored per document).** This is the exact set of
fields v1 persists per ingested PDF — finalize it before building:

| Field | Type | Notes |
|---|---|---|
| `document_id` | string | Stable, partner-generated. The join key for everything downstream. |
| `filename` | string | Original upload name. |
| `title` | string | Extracted from the paper; falls back to filename. |
| `arxiv_id` | string \| null | Best-effort detection. |
| `num_pages` | number | From the PDF. |
| `num_chunks` | number | Produced by the single chunking strategy. |
| `chunking` | string | The strategy identifier (one value in v1). |
| `status` | enum | `uploaded` → `ingesting` → `ready` \| `failed`. |
| `created_at` | ISO 8601 | Ingest timestamp. |

### 4.2 `POST /ask` — grounded on explicit document IDs

The one substantive change to the chat contract: **`document_ids` is now part of
the request.** The caller selects which ingested docs to ground against, and the
engine constrains retrieval to exactly those. This is the core of "grounded,
cited answers" — the context is chosen, not guessed.

```jsonc
// POST /ask
{
  "query": "What problem does DPR solve?",
  "document_ids": ["doc_abc", "doc_def"], // NEW — required; the grounding set
  "session_id": "sess_123",               // app-owned
  "user_id": "user_42",                   // for usage attribution (persisted app-side)
  "history": [
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ],
  "options": { "stream": true }
}
```

```jsonc
// 200
{
  "answer": "DPR replaces sparse retrieval with dense embeddings... [1][2]",
  "sources": [
    {
      "n": 1,
      "document_id": "doc_abc",  // NEW — ties each citation to a selected doc
      "title": "Dense Passage Retrieval...",
      "section": "Method",
      "text": "..."
    }
  ],
  "usage": { "input_tokens": 812, "output_tokens": 240, "cost_usd": 0.0 },
  "trace_id": "lf_abc123"
}
```

Contract notes:
- `document_ids` is **required** and must be non-empty. An empty/absent set is a
  400, not an implicit "search everything" — v1 grounding is always explicit.
- Every `source` carries its `document_id`, so the UI can label citations by
  which selected paper they came from.

### 4.3 `POST /evaluate` — lightweight, sampled, three scores

Evaluation is deliberately cheap: **random sampling, not scoring every
response.** Each sampled turn is scored 0–1 on three axes, and the endpoint can
compare configurations (e.g. different `document_ids` or chunking) on the same
questions.

```jsonc
// POST /evaluate
{
  "mode": "sample",                 // "sample" | "compare"
  "sample_rate": 0.1,               // score ~10% of answered turns
  "since": "2026-07-01T00:00:00Z",  // window to sample from
  // compare mode only: the configs to run the same queries against
  "configs": [
    { "label": "A", "document_ids": ["doc_abc"] },
    { "label": "B", "document_ids": ["doc_abc", "doc_def"] }
  ]
}
```

```jsonc
// 200
{
  "results": [
    {
      "config": "A",
      "n": 12,                       // turns scored
      "scores": {                    // means over the sample, each 0–1
        "groundedness": 0.86,        // is the answer supported by retrieved chunks?
        "answer_relevance": 0.79,    // does it actually answer the question?
        "correctness": 0.71          // is it factually right vs. reference?
      }
    }
  ]
}
```

Contract notes:
- All three scores are floats in `[0, 1]`; report the **mean over the sample**
  plus `n`.
- We intentionally do **not** gate answers on eval scores in v1 — evaluate is an
  observability/comparison tool, not an inline filter.

---

## 5. The two-step ingestion UX

Preserve the separation between **upload** and **ingest** — they are two
distinct steps, not one:

1. **Upload.** The user adds one or more PDFs. Files land somewhere addressable
   (each gets an `upload_id`); nothing is chunked or embedded yet. The user can
   keep adding files.
2. **Done → ingest.** A single **"Done"** action triggers ingestion for all
   uploaded files **in parallel**. Each file transitions
   `uploaded → ingesting → ready` (or `failed`) and, on success, surfaces its
   `document_id` and metadata (§4.1).

Then, in the **ask** flow, the user picks from the ingested documents (a
dropdown / multi-select of `ready` docs) and the selected `document_ids` are
passed into `POST /ask` (§4.2). Selection before asking is how grounding stays
explicit end to end.

## 6. One chunking strategy for v1

**Pick one chunking approach and evaluate it before expanding.** Do not
experiment with multiple strategies in v1 — that multiplies the surface area
before there's a baseline to compare against.

- v1 strategy: **section-aware chunks, ~800 tokens with ~100 token overlap**
  (identifier `section-800-100`), consistent with the original plan's ingestion
  step.
- The strategy identifier is stored per document (`chunking` field) so that when
  we *do* expand, `evaluate` in `compare` mode can score strategies head to head.

---

## 7. Sequencing — unblock integration quickly

The goal is to let front-end and back-end work proceed in parallel without one
blocking the other:

1. **Get `POST /ingest` (even mock) into the repo first**, returning the §4.1
   shape with stable `document_id`s. Front-end doc-selection work can then build
   against something concrete.
2. **Land `POST /ask` with `document_ids`** — extend the existing mock
   (`backend/src/`) to accept and echo the selected IDs before the real engine
   is wired.
3. **Add `POST /evaluate`** last of the three; it consumes turns the other two
   produce.
4. Accept that the **first integration will be messy** — wire the pipe end to
   end with mocks, then replace mocks with the real engine one endpoint at a
   time. This mirrors the backend vertical-slice approach already in the repo.

## 8. What changes in the existing docs

| Doc | Change |
|---|---|
| [`application-developer-role.md`](./application-developer-role.md) | Endpoint list narrows to `/ingest`, `/ask`, `/evaluate`; `/ask` gains `document_ids`; ingest becomes a user action; relations/gaps/voice/usage-API move to "deferred." |
| [`two-sided-architecture.md`](./two-sided-architecture.md) | A v1 diagram: retrieval→QA only, no relation/gap agents, no graph DB; `/ask` carries `document_ids`. Full diagram kept as target state. |
| Frontend contract (`frontend/src/lib/types.ts`) | `AskRequest` should gain `document_ids: string[]` when the ask flow is wired to real selection (proposed follow-up, not part of this docs change). |
