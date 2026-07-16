# ArXivRAG — Future roadmap

Honest map of **what is built**, **what the architecture doc describes**, and **what comes next**.  
Use this with [agent-service-architecture.md](agent-service-architecture.md) and the core demo deck ([demo-ab-unified.html](demo-ab-unified.html) — titled **ArXivRAG Core — Architecture · Stats · Examples · Learnings**).

Models today: embed `nomic-embed-text` · answer `qwen2.5:7b` · judge `llama3.1:8b`.

---

## Scoreboard

| Area | Status | Notes |
|------|--------|--------|
| Agentic `POST /ask` | **Built** | Deep Agent + tool `answer_corpus_question` → Naive RAG |
| Demo deck (`docs/demo/`) | **In PR #80** | `demo-ab-unified.html` on `feat/dual-ingest-and-ab-demo` |
| Dual ingest | **In PR #80** | `POST /ingest` fills `papers` + `papers_sentence_window` |
| A/B + LLM-as-a-judge (demo suite) | **In PR #80** | Suite CSV + `compare_ask_paths --suite demo-ab` — offline only |
| Summary store | **Built** | SQLite for `POST /summary` (DB read, not a “cache”) |
| Corpus metadata | **Built** | In-memory reuse for `GET /corpus` |
| Token streaming (#22) | **Separate branch** | `feat/token-streaming` — do not bundle with dual-ingest |
| Session / conversation memory | **Not built** | Graph gets a single user message per turn |
| Eval as product API | **Not built** | Script only (promote later) |
| Multi-tool agent | **Not built** | One corpus QA tool |
| Hosted inference (#38) | **Not built** | Ollama is local-only; blocks deploy — see [Production path](#production-path-hosted-inference) |
| External vector store | **Not built** | Qdrant embedded on disk; dies with the container |

---

## Now (ship / demo)

- [PR #80](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/pull/80): demo deck + dual ingest + demo-ab eval suite
- Deck: [demo-ab-unified.html](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/blob/feat/dual-ingest-and-ab-demo/docs/demo/demo-ab-unified.html)
- Agentic architecture slides that show Deep Agent → tool → Naive RAG (already true in code)
- Keep eval labeled as **offline tooling**, not a peer chat entrypoint
- Run suite: `python scripts/compare_ask_paths.py --suite demo-ab` (from `agent-service/`, after dual ingest)

---

## Next (high demo value)

### 1. Token streaming — GitHub #22 *(own PR / own branch)*

ChatGPT-style tokens in the UI. Needs all three layers:

1. Agent streams Ollama tokens (+ optional status events: retrieving / generating)
2. Backend proxies the stream (no full-buffer JSON)
3. Frontend `useChat` appends tokens live

**Keep this on a separate branch from dual-ingest** so each can merge to `master` independently.

### 2. Session memory into the Deep Agent

Pass recent thread messages into `graph.invoke`, not only the latest user string.  
Makes follow-ups (“compare that to RAG”) work without pretending the model remembers.

### 3. Eval as an admin/CI path

Promote `compare_ask_paths` → authenticated `POST /evaluate/compare` or a CI job.  
Still not on the hot chat path.

### 4. Honest naming for the summary store

API/metrics: prefer `from_store` / `store_hit` over “cache” language.

---

## Later

| Item | Why |
|------|-----|
| Richer tool belt | e.g. `summarize_paper` (hits SQLite store), `list_corpus` — feels more agentic |
| Wire `arxiv_id` / `k` into the tool | Retrieval scope (#27) |
| Prisma chat history (#16) | Durable memory across reloads |
| Auth stub (#26 / #28) | Personal memory needs identity |
| Ingest worker/queue ([#87](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/87)) | Productionize dual ingest as a job, not only sync HTTP |
| Hosted inference ([#38](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/38)) | Removes the local-Ollama dependency; the actual deploy blocker |

---

## Stretch

- Optional agent choice of Naive RAG vs sentence-window **after** more eval evidence (do not hardcode “B wins”)
- Answer memoization (short TTL, exact key) — separate from `/summary`, default off for demos
- Paper relationship graph / deeper analytics

---

## Production shape of “supporting paths”

| Path | Today | Production shape |
|------|-------|------------------|
| Dual ingest | Sync `POST /ingest` | Queue / worker job ([#87](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/87)) |
| A/B + judge | Manual script | CI or admin batch |
| `/summary`, `/corpus` | Sync APIs | Stay APIs (+ store); optional precompute job |
| Chat `/ask` | Agentic sync JSON | Agentic **streaming** (#22) |

---

## Production path: hosted inference

Tracked as **[#38](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/38)** (Part 2 —
the remaining hard dependency). That issue holds the acceptance criteria; this
section records the *shape* of the answer and the constraints that pick it.

Two stateful dependencies stand between the current architecture and a
deployment. Both are local-only by construction, and neither is a rewrite —
the seams already exist.

| Dependency | Today | Blocks production because | Production shape |
|------------|-------|---------------------------|------------------|
| LLM + embeddings | Ollama on `host.docker.internal` | Needs a GPU host with models resident next to the app | Rent inference over HTTPS; `LLM_PROVIDER` selects it |
| Qdrant | Embedded, `agent-service/qdrant_data/` | Dies with the container; can’t be shared across replicas | Qdrant as its own service + real volume (or managed) |

### The seam is already cut

`providers/base.py` is a two-method Protocol (`generate`, `embed`);
`providers/factory.py` is a one-branch switch on `settings.llm_provider` that
raises `ValueError` for anything but `ollama`. A hosted provider is a new file
implementing that Protocol plus a second branch. `vectorstore.py` is likewise
the only module that knows where Qdrant lives.

### Constraint: embeddings, not generation, is the hard part

Counterintuitive but load-bearing. **Generation is easy to rent at full model
parity** — `qwen2.5:7b` is served by OpenRouter, Together, and Ollama Cloud, so
the model stays the same model. **Embeddings are the constraint**: OpenRouter is
generation-only, and whether Ollama Cloud serves `nomic-embed-text` is
**unverified — check before committing to a provider.** If it doesn’t, the
options are self-hosting only the embedder, or swapping to a hosted one
(Voyage, OpenAI) and paying the consequences below.

This asymmetry also splits `get_llm()` and `get_embedder()`, which today return
the same Ollama object. Two providers, two keys.

### Consequences of changing the embedding model

Not blockers, but they are not free, and they are why the embedder is worth
keeping if possible:

- **Re-ingest is mandatory.** Different embedder → different vector space and
  dimensions. Existing `qdrant_data/` is garbage; the two can’t be mixed. The
  corpus is small, so this is minutes, not hours.
- **Retrieval thresholds decalibrate.** `min_retrieval_score` (0.50),
  `gray_zone_upper` (0.55), and the `_b` variants are tuned to
  `nomic-embed-text`’s score distribution. After a swap they aren’t wrong —
  they’re calibrated to nothing. Re-tune against the eval suite.
- **Published A/B numbers stop transferring.** Any `/evaluate/compare` result
  cited from local runs needs re-running against prod inference.

### Why OpenRouter over a frontier API

For *this* project specifically: the experiment is retrieval strategy (Naive vs
sentence-window vs Self-RAG), which needs the generation model held **constant**
as the control. Keeping `qwen2.5:7b` via OpenRouter preserves that; switching to
Claude/GPT confounds the comparison with a model change. OpenRouter is also
OpenAI-compatible, so the provider is a thin HTTP client and `llm_model` becomes
`qwen/qwen-2.5-7b-instruct`.

**Caveat on “same model”:** identical weights ≠ identical behavior. Hosted
endpoints vary in quantization (Ollama’s default `qwen2.5:7b` is Q4; a provider
may serve fp16 or its own quant), sampling defaults, and context window. Fine
for a demo; not bit-identical to the laptop.

### What hosted inference changes beyond the swap

`generate()` is currently a call to localhost that either works or doesn’t.
Over the internet it rate-limits, fails transiently, and costs per token — so it
wants retry with backoff and a timeout that isn’t `ollama_timeout_seconds`’
120s. The `@lru_cache` single-client pattern stays correct (SDK clients are
meant to be reused). Keys come from the platform secret store, never a baked
`.env`. `/health` gains provider reachability so orchestration gates traffic
rather than failing per-request (already AC’d in #38).

### Ordering

Part 1 of #38 (error surfacing — the deferred patch at
`docs/deferred-work/ollama-error-handling.patch`) lands first: it’s independent,
already written, and makes provider failure legible before there’s a *remote*
provider to fail. Then the provider swap, then externalize Qdrant.

```mermaid
flowchart LR
    P1["#38 Part 1<br/>error surfacing<br/>(patch exists)"] --> VERIFY{"nomic-embed-text<br/>hosted anywhere?"}
    VERIFY -->|yes| PARITY["Full parity:<br/>rent both models"]
    VERIFY -->|no| SPLIT["Swap embedder<br/>→ re-ingest<br/>→ re-tune thresholds"]
    PARITY --> QDRANT["Externalize Qdrant<br/>(vectorstore.py)"]
    SPLIT --> QDRANT
    QDRANT --> DEPLOY["Stateless containers<br/>no GPU host"]
```

---

## Branching rule (for you)

- **`feat/dual-ingest-and-ab-demo`** — dual ingest, demo-ab suite, demo deck/docs (PR #80)  
- **`feat/token-streaming`** — Issue #22 only  

Merge whichever is ready first; do not bundle them.
