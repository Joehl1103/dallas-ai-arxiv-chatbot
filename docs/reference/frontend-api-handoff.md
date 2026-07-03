# ArXivRAG — Frontend API Handoff (live backend)

**Base URL (dev):** `http://localhost:8000`  
**Interactive docs:** `http://localhost:8000/docs` (Swagger — try every endpoint in the browser)

All paths below are **live today** (no `/v1` prefix yet). Request and response bodies are JSON.

---

## Two different “analytics” (don’t mix them up)

| | **Corpus analytics** | **Admin / usage analytics** |
|---|---|---|
| **Endpoint** | `GET /analytics/corpus` | `GET /analytics/usage` |
| **Who it’s for** | **End users / researchers** browsing the paper library | **You / ops** monitoring the running server |
| **What it shows** | How papers **relate to each other** — shared datasets and baselines across 2+ papers | Request counts, latency, cache hit rate, CPU/RAM, GPU |
| **Needs LLM?** | No (reads stored summaries) | No |
| **Example use in UI** | “3 papers in your corpus all use Natural Questions” | Admin dashboard: GPU %, p95 latency on `/summary` |

**Corpus analytics in one sentence:**  
After users generate summaries, this endpoint groups papers that share the same dataset or baseline — useful for “what overlaps in my library?”

**Admin analytics in one sentence:**  
Operational health of the backend — how busy it is, how fast endpoints respond, and host resource usage.

> **Note:** Admin metrics are also visualized in a separate Streamlit app (`metrics_dashboard.py` on port **8502**). That is a **dev prototype only**. Your real demo UI should call `GET /analytics/usage` directly.

---

## Endpoints your frontend should wire up

### 1. Health check
`GET /health`

```json
{
  "status": "ok",
  "llm_provider": "ollama",
  "llm_model": "qwen2.5:7b",
  "embed_model": "nomic-embed-text"
}
```

---

### 2. Ingest papers (idempotent)
`POST /ingest`

**Request:**
```json
{
  "arxiv_ids": ["2004.04906", "2005.11401"],
  "force": false
}
```
- Omit `arxiv_ids` → ingests the backend’s default 5-paper set.
- `force: false` → already-indexed papers are **skipped** (no re-chunking).

**Response (example):**
```json
{
  "requested": ["2004.04906", "2005.11401"],
  "indexed": [],
  "skipped_already_indexed": ["2004.04906", "2005.11401"],
  "papers_loaded": 0,
  "total_sections": 0,
  "total_chunks": 0,
  "vector_size": 768
}
```

---

### 3. Ask a question (Q&A with citations)
`POST /ask`

**Request:**
```json
{
  "query": "What problem does DPR solve?",
  "k": 5,
  "arxiv_id": "2004.04906"
}
```
- `arxiv_id` optional — omit to search all ingested papers.

**Response (shape):**
```json
{
  "answer": "Dense Passage Retrieval (DPR) addresses ...",
  "sources": [
    {
      "n": 1,
      "chunk_id": "uuid-here",
      "score": 0.72,
      "title": "Dense Passage Retrieval for Open-Domain Question Answering",
      "arxiv_id": "2004.04906",
      "section": "1 Introduction",
      "chunk_index": 0,
      "text": "Open-domain question answering ..."
    }
  ]
}
```

**UI suggestion:** Render `answer` as the main text; show `sources[]` as expandable citation cards (`section`, `score`, `text`).

---

### 4. Paper summary card (5 terse fields)
`POST /summary`

**Request:**
```json
{
  "arxiv_id": "2004.04906",
  "k": 4,
  "force_refresh": false
}
```
- First call per paper: slow (~1 min). Later calls: instant (`cached: true`).
- `404` if paper not ingested yet.

**Response (live DPR example):**
```json
{
  "arxiv_id": "2004.04906",
  "title": "Dense Passage Retrieval for Open-Domain Question Answering",
  "fields": {
    "datasets_used": "Natural Questions,TriviaQA,WebQuestions,CuratedTREC,SQuAD",
    "baselines_compared": "BM25",
    "main_result": "On Natural Questions top-20 retrieval, DPR reaches 78.4% vs. 59.1% for BM25.",
    "method_summary": "DPR proposes a dual encoder approach trained using in-batch negative sampling.",
    "limitations": "Not found"
  },
  "sources": [
    {
      "n": 1,
      "chunk_id": "...",
      "score": 0.816,
      "title": "Dense Passage Retrieval for Open-Domain Question Answering",
      "arxiv_id": "2004.04906",
      "section": "4.2 Question Answering Datasets",
      "chunk_index": 3,
      "text": "Table 2: Top-20 & Top-100 retrieval accuracy ..."
    }
  ],
  "cached": true
}
```

**Field semantics for UI labels:**

| JSON key | Display label | Format |
|---|---|---|
| `datasets_used` | Datasets used | Comma-separated list → render as tags/chips |
| `baselines_compared` | Baselines compared | Comma-separated list → tags/chips |
| `main_result` | Main result | One sentence: metric + dataset + scores |
| `method_summary` | Method | One sentence: architecture + training |
| `limitations` | Limitations | One sentence, or `"Not found"` |

**UI suggestion:** One “summary card” per paper; badge when `cached === true`; orange/warning style when a field is `"Not found"`.

---

### 5. Corpus analytics (end-user insights)
`GET /analytics/corpus`

**Response (live example — only 1 paper summarized so far):**
```json
{
  "paper_count": 5,
  "papers_with_summary": 1,
  "shared_datasets": [],
  "shared_baselines": []
}
```

**Response (when 2+ papers have summaries and overlap):**
```json
{
  "paper_count": 5,
  "papers_with_summary": 3,
  "shared_datasets": [
    {
      "name": "Natural Questions",
      "arxiv_ids": ["2004.04906", "2005.11401"]
    }
  ],
  "shared_baselines": [
    {
      "name": "BM25",
      "arxiv_ids": ["2004.04906", "2005.11401", "2002.08909"]
    }
  ]
}
```

**UI suggestion:** “Corpus overview” panel — show counts at top; list shared items as “Dataset X used in N papers” with links to each `arxiv_id`.

**Prerequisite:** Summaries must exist (`POST /summary` per paper). Overlap lists stay empty until at least 2 papers share a dataset/baseline name.

---

### 6. Admin / usage analytics (ops dashboard)
`GET /analytics/usage`

**Response (live example, truncated for readability):**
```json
{
  "requests": {
    "started_at": "2026-06-30T21:36:22.384875+00:00",
    "total_requests": 5,
    "total_errors": 0,
    "endpoints": {
      "/summary": {
        "requests": 3,
        "errors": 0,
        "latency_ms_p50": 5.4,
        "latency_ms_p95": 60358.7
      },
      "/health": {
        "requests": 1,
        "errors": 0,
        "latency_ms_p50": 2.6,
        "latency_ms_p95": 2.6
      }
    },
    "summary_cache": {
      "hits": 2,
      "misses": 1,
      "hit_rate": 0.667
    }
  },
  "system": {
    "available": true,
    "cpu_percent": 8.9,
    "ram_total_mb": 32472,
    "ram_used_mb": 19018,
    "ram_percent": 58.6,
    "process_rss_mb": 200
  },
  "gpu": {
    "available": true,
    "gpus": [
      {
        "name": "NVIDIA GeForce RTX 4050 Laptop GPU",
        "utilization_percent": 39.0,
        "memory_used_mb": 87.0,
        "memory_total_mb": 6141.0
      }
    ]
  }
}
```

**UI suggestion:** Separate admin route (not shown to regular researchers). Progress bars for RAM/GPU; table of `endpoints`; cache hit rate as a KPI.

**Note:** Request metrics reset when the backend restarts. No auth yet (local demo only).

---

## What is NOT built yet (frontend should not expect these)

| Planned | Status |
|---|---|
| `GET /papers` — list indexed papers with titles | Not built |
| Async ingest + job polling | Not built (ingest is synchronous) |
| `/v1` prefix | Not built (use root paths above) |
| LLM-as-judge evaluation endpoint | Not built |

Full target contract (including planned endpoints): `ProjectPlan/api-contract-v1.md`

---

## Quick reference — which screen calls what

| User-facing screen | API calls |
|---|---|
| Upload / ingest papers | `POST /ingest` |
| Chat / Q&A | `POST /ask` |
| Paper summary card | `POST /summary` |
| “Corpus insights” / paper relationships | `GET /analytics/corpus` |
| Admin / metrics dashboard | `GET /analytics/usage` |
| Status indicator in header | `GET /health` |

---

## Streamlit vs real demo

| App | Port | Purpose |
|---|---|---|
| `streamlit_app.py` | 8501 | Dev tester: ingest, ask, summary card, benchmark |
| `metrics_dashboard.py` | 8502 | Dev prototype for admin metrics only |
| **Your team’s frontend** | TBD | Production demo — use JSON endpoints above |

The Streamlit apps are **not** the final UI. Share this document + `http://localhost:8000/docs` with your frontend teammate.
