# ArXivRAG - API Contract v1 (Frontend Handoff)

Status: DRAFT for frontend to build against. Backend implementation may lag; field
names and shapes here are the contract. Breaking changes will bump to `/v2`.

Base URL (dev): `http://localhost:8000`
All paths are prefixed with `/v1`. All bodies and responses are JSON (UTF-8).
Timestamps are ISO-8601 UTC strings (e.g. `2026-06-30T16:20:05Z`).

---

## 0. Implementation status (as of 2026-06-30)

This contract is the TARGET shape. Today's running backend is a subset, and the live
endpoints are at the ROOT (no `/v1` prefix yet).

Live now (root path):
- `GET /health` - matches Section 2 (minus `version`).
- `POST /ingest` - IMPLEMENTED with idempotency: body `{arxiv_ids?, force?}`. Currently
  SYNCHRONOUS (no async job_id yet). Returns `requested / indexed / skipped_already_indexed
  / papers_loaded / total_sections / total_chunks / vector_size`.
- `POST /ask` - matches Section 5 (no `meta` block yet).
- `POST /summary` - this is the Section 6 "extract" feature, implemented. Body
  `{arxiv_id, k?, force_refresh?}`. Returns `arxiv_id, title, fields{...}, sources[], cached`.
  Fields are TERSE now: `datasets_used` and `baselines_compared` are comma-separated name
  lists; the rest are one short sentence. Computed summaries are persisted in a SQLite store
  (`summary_store.db`) so repeat calls return instantly; `cached: true` indicates a store hit.
- `GET /analytics/corpus` - IMPLEMENTED (end-user insights). Returns
  `{paper_count, papers_with_summary, shared_datasets[], shared_baselines[]}`, where each
  shared item is `{name, arxiv_ids[]}` for datasets/baselines used by 2+ summarized papers.
  Computed from stored summaries (no LLM). Names matched case-insensitively; aliases like
  "NQ" vs "Natural Questions" are not yet unified.
- `GET /analytics/usage` - IMPLEMENTED (admin/ops view), and EXTENDS Section 7.2 with live
  host metrics. Returns:
    `requests`: `{started_at, total_requests, total_errors, endpoints{path: {requests,
      errors, latency_ms_p50, latency_ms_p95}}, summary_cache{hits, misses, hit_rate}}`
    `system`: `{available, cpu_percent, ram_total_mb, ram_used_mb, ram_percent, process_rss_mb}`
    `gpu`: `{available, gpus[{name, utilization_percent, memory_used_mb, memory_total_mb}]}`
  Request metrics are in-memory (reset on restart). `system`/`gpu` blocks report
  `available: false` with a reason if psutil/nvidia-smi are unavailable. No admin-token auth yet.

Planned / not built yet:
- `/v1` prefixing, async ingest jobs + `GET /ingest/status/{job_id}`.
- `GET /papers`, `GET /papers/{arxiv_id}`, `DELETE /papers/{arxiv_id}`.
- `GET /cache/stats`; admin-token auth on admin endpoints.
- `meta {cache_hit, latency_ms, model}` envelope on `/ask`.

Note on caching: persistence is a SQLite key-value store via Python's stdlib `sqlite3`
(NOT Redis or diskcache). An in-memory cache layer is intentionally deferred.

---

## 1. Conventions

### 1.1 Response envelope for "expensive" calls
Any endpoint that runs retrieval or an LLM returns a `meta` object so the UI can show
latency and cache state:

```json
"meta": {
  "cache_hit": false,
  "latency_ms": 1840,
  "model": "qwen2.5:7b"
}
```

### 1.2 Error shape
All errors use a consistent body and appropriate HTTP status:

```json
{
  "error": {
    "code": "PAPER_NOT_INDEXED",
    "message": "arxiv_id 2004.04906 is not in the index. Ingest it first.",
    "detail": null
  }
}
```

Error codes used in v1: `VALIDATION_ERROR` (422), `PAPER_NOT_INDEXED` (404),
`JOB_NOT_FOUND` (404), `INGEST_FAILED` (502, upstream fetch/parse error),
`LLM_UNAVAILABLE` (503), `INTERNAL_ERROR` (500).

### 1.3 Auth
- End-user endpoints: no auth in v1 (local/demo).
- Admin endpoints (`/v1/analytics/usage`, `/v1/cache/*`): require header
  `X-Admin-Token: <token>`. In v1 the token is read from backend env `ADMIN_TOKEN`.
  Frontend admin views must send this header; it is configurable, not hardcoded.

---

## 2. Health

`GET /v1/health`

Response `200`:
```json
{
  "status": "ok",
  "version": "1.0.0",
  "llm_provider": "ollama",
  "llm_model": "qwen2.5:7b",
  "embed_model": "nomic-embed-text"
}
```

---

## 3. Ingestion (async job pattern)

Ingestion is slow (minutes with local models), so it is asynchronous. The frontend
starts a job, gets a `job_id`, and polls for status.

### 3.1 Start ingestion
`POST /v1/ingest`

Request:
```json
{
  "arxiv_ids": ["2004.04906", "2005.11401"],
  "force_reingest": false
}
```
- `arxiv_ids` (required): list of arXiv IDs.
- `force_reingest` (optional, default `false`): when `false`, IDs already in the index
  are skipped (idempotent - see Section 8). When `true`, they are re-fetched, re-parsed,
  re-embedded, and their cached answers/summaries are invalidated.

Response `202 Accepted`:
```json
{
  "job_id": "f3c1a0e2-...",
  "status": "queued",
  "arxiv_ids": ["2004.04906", "2005.11401"],
  "accepted_at": "2026-06-30T16:20:05Z"
}
```

### 3.2 Poll ingestion status
`GET /v1/ingest/status/{job_id}`

Response `200`:
```json
{
  "job_id": "f3c1a0e2-...",
  "status": "running",
  "progress": { "total": 2, "completed": 1, "current_arxiv_id": "2005.11401" },
  "results": [
    {
      "arxiv_id": "2004.04906",
      "status": "indexed",
      "title": "Dense Passage Retrieval for Open-Domain Question Answering",
      "sections": 14,
      "chunks": 96,
      "error": null
    }
  ],
  "started_at": "2026-06-30T16:20:06Z",
  "finished_at": null,
  "error": null
}
```
- `status` (job): `queued` | `running` | `completed` | `failed`.
- per-paper `results[].status`: `indexed` | `skipped_already_indexed` | `failed`.
- `404 JOB_NOT_FOUND` if the id is unknown.

> Note for FE: jobs are tracked in-process in v1 and do not survive a backend restart.
> Poll every ~2s while `status` is `queued`/`running`. Stop on `completed`/`failed`.

---

## 4. Papers (corpus state)

### 4.1 List indexed papers
`GET /v1/papers`

Response `200`:
```json
{
  "total": 2,
  "papers": [
    {
      "arxiv_id": "2004.04906",
      "title": "Dense Passage Retrieval for Open-Domain Question Answering",
      "chunk_count": 96,
      "source": "ar5iv_html",
      "indexed_at": "2026-06-30T16:21:10Z",
      "has_summary": true
    }
  ]
}
```

### 4.2 Paper detail
`GET /v1/papers/{arxiv_id}`

Response `200`: same fields as above plus `sections: [{ "section_title": "1 Introduction", "chunk_count": 7 }]`.
`404 PAPER_NOT_INDEXED` if missing.

### 4.3 (Optional) Remove a paper
`DELETE /v1/papers/{arxiv_id}` -> `200 { "arxiv_id": "...", "deleted_chunks": 96 }`.
Also invalidates that paper's cached answers/summaries. Useful before a clean re-ingest.

---

## 5. Ask (grounded Q&A with citations)

`POST /v1/ask`

Request:
```json
{
  "query": "What problem does the DPR paper solve?",
  "k": 5,
  "arxiv_id": "2004.04906"
}
```
- `query` (required, min length 1).
- `k` (optional, default 5, range 1-20): number of retrieved chunks.
- `arxiv_id` (optional): restrict retrieval to one paper. Omit to search the whole corpus.

Response `200`:
```json
{
  "answer": "The paper addresses retrieval quality in open-domain QA ... [1][2]",
  "sources": [
    {
      "n": 1,
      "chunk_id": "a1b2c3d4-...",
      "score": 0.526,
      "title": "Dense Passage Retrieval for Open-Domain Question Answering",
      "arxiv_id": "2004.04906",
      "section": "1 Introduction",
      "chunk_index": 0,
      "text": "..."
    }
  ],
  "meta": { "cache_hit": false, "latency_ms": 2210, "model": "qwen2.5:7b", "retrieved_k": 5 }
}
```
- If nothing relevant is found: `answer` is a safe fallback string and `sources` is `[]`.

---

## 6. Extract (per-paper structured summary)

Returns five fixed fields, each retrieved with its own targeted query (avoids the
topic-drift failure seen in the removed Method B). Results are cached per paper.

`POST /v1/extract`

Request:
```json
{ "arxiv_id": "2004.04906", "force_refresh": false }
```

Response `200`:
```json
{
  "arxiv_id": "2004.04906",
  "title": "Dense Passage Retrieval for Open-Domain Question Answering",
  "fields": {
    "datasets_used": "Natural Questions, TriviaQA, WebQuestions, CuratedTREC, SQuAD v1.1",
    "baselines_compared": "BM25, ORQA, REALM",
    "main_result": "Top-20 retrieval accuracy 78.4% vs 59.1% for BM25 on Natural Questions",
    "method_summary": "Dual BERT encoders (question + passage) trained with in-batch negatives; dot-product similarity for retrieval.",
    "limitations": "Requires labeled QA pairs for training; dense index memory footprint."
  },
  "sources": [
    { "n": 1, "chunk_id": "...", "score": 0.61, "title": "...", "arxiv_id": "2004.04906", "section": "3 DPR", "chunk_index": 2, "text": "..." }
  ],
  "meta": { "cache_hit": true, "latency_ms": 4, "model": "qwen2.5:7b" }
}
```
- Any field the model cannot ground returns the literal string `"Not found"` (a fail-safe: the
  model is told to emit this rather than guess a number it cannot see). Today `main_result` uses a
  wider retrieval (`k=10`) + a results-table query so it surfaces a real number; e.g. DPR returns
  `"89.1%"` (a verified cell from the DPR-vs-BM25 results table). The value is grounded (present in
  a source chunk) but may be a single cell rather than the canonical headline comparison.
- `force_refresh: true` bypasses and rewrites the cache.
- `404 PAPER_NOT_INDEXED` if the paper is not ingested yet.

> FE tip: drive Tab 1 (summary table) by calling this once per `arxiv_id` from
> `GET /v1/papers`. After the first run it is cache-served (sub-10ms).

---

## 7. Analytics

### 7.1 End-user: corpus insights
`GET /v1/analytics/corpus`

Derived from the cached extractions. Powers the "how the papers relate" view.

Response `200`:
```json
{
  "paper_count": 5,
  "total_chunks": 480,
  "papers_with_summary": 5,
  "shared_datasets": [
    { "name": "Natural Questions", "arxiv_ids": ["2004.04906", "2005.11401", "2007.01282"] },
    { "name": "TriviaQA", "arxiv_ids": ["2004.04906", "2005.11401"] }
  ],
  "shared_baselines": [
    { "name": "BM25", "arxiv_ids": ["2004.04906", "2005.11401"] }
  ]
}
```
- `shared_*` lists only include items referenced by 2+ papers (exact/near-exact string
  match in v1; see Open Questions for the known "NQ" vs "Natural Questions" limitation).

### 7.2 Admin: usage + ops metrics
`GET /v1/analytics/usage?window=24h`  (requires `X-Admin-Token`)

Response `200`:
```json
{
  "window": "24h",
  "totals": { "ask_requests": 120, "extract_requests": 25, "ingest_jobs": 3 },
  "latency_ms": { "ask_p50": 1900, "ask_p95": 5200, "extract_p50": 8, "extract_p95": 14200 },
  "cache": { "ask_hit_rate": 0.34, "extract_hit_rate": 0.80, "embedding_hit_rate": 0.62 },
  "errors": { "ask": 1, "ingest": 0, "extract": 0 }
}
```

---

## 8. Idempotent ingestion (design the FE can rely on)

Goal: a PDF/paper indexed once is not re-embedded on every call.

1. Stable IDs: each chunk has a deterministic `uuid5` id, so re-ingesting overwrites the
   same points (no duplicates) - already true today in `pipeline.py`.
2. Skip-if-present: before processing an `arxiv_id`, the backend checks the index. If the
   paper is already present and `force_reingest=false`, it returns
   `status: "skipped_already_indexed"` without fetching/parsing/embedding.
3. Re-ingest path: `force_reingest=true` re-runs the full pipeline and invalidates that
   paper's cached answers and summary.

FE contract: calling `POST /v1/ingest` with already-indexed IDs is safe and cheap; the
status response tells you exactly which were `indexed` vs `skipped_already_indexed`.

---

## 9. Caching strategy (ops perspective)

Three independent cache layers. All report into `GET /v1/cache/stats` (admin) and the
`meta.cache_hit` flag on responses.

| Layer | Key | When it helps | TTL / invalidation |
|---|---|---|---|
| Embedding cache | `hash(text + embed_model)` | Re-embedding identical query/chunk text during iteration and repeated questions | Long-lived; bust on `embed_model` change |
| Answer cache | `hash(query + k + arxiv_id + llm_model + prompt_version)` | Same question asked again (demo, repeated UI calls) | Invalidate for an `arxiv_id` when it is re-ingested/deleted |
| Extraction cache | `arxiv_id + llm_model + prompt_version` | Biggest win: each extraction = 5 LLM calls/paper | Invalidate on re-ingest/delete of that paper or prompt change |

Recommended storage:
- v1 (prototype, single process): `diskcache` (persistent on disk, thread-safe, zero infra).
  Survives restarts, unlike Streamlit `session_state`.
- Production / multi-process: Redis (shared across workers, TTL native).

`GET /v1/cache/stats` (admin):
```json
{
  "answers":    { "hits": 41, "misses": 79, "hit_rate": 0.34, "size": 79 },
  "extractions":{ "hits": 20, "misses": 5,  "hit_rate": 0.80, "size": 5 },
  "embeddings": { "hits": 310,"misses": 190,"hit_rate": 0.62, "size": 190 }
}
```

---

## 10. Out of scope for v1 (so FE doesn't build against it yet)
- Topic/keyword discovery search over external arXiv (only ingest-by-id in v1).
- Cross-paper relationship graph beyond shared dataset/baseline lists.
- LLM-as-judge automated scoring endpoints.
- Auth beyond a static admin token.

## 11. Open questions / known limits
- `shared_*` matching is exact-string in v1: "NQ" will not match "Natural Questions".
- Admin metrics in v1 are in-process counters (reset on restart); persist to SQLite if you
  need history across restarts.
- Provider is Ollama-only today; swapping to a hosted API model (Groq/OpenAI/Anthropic) is
  a new provider class in `app/providers/factory.py`, not a config flip.
