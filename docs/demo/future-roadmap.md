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
| Ingest worker/queue | Productionize dual ingest as a job, not only sync HTTP |

---

## Stretch

- Optional agent choice of Naive RAG vs sentence-window **after** more eval evidence (do not hardcode “B wins”)
- Answer memoization (short TTL, exact key) — separate from `/summary`, default off for demos
- Paper relationship graph / deeper analytics

---

## Production shape of “supporting paths”

| Path | Today | Production shape |
|------|-------|------------------|
| Dual ingest | Sync `POST /ingest` | Queue / worker job |
| A/B + judge | Manual script | CI or admin batch |
| `/summary`, `/corpus` | Sync APIs | Stay APIs (+ store); optional precompute job |
| Chat `/ask` | Agentic sync JSON | Agentic **streaming** (#22) |

---

## Branching rule (for you)

- **`feat/dual-ingest-and-ab-demo`** — dual ingest, demo-ab suite, demo deck/docs (PR #80)  
- **`feat/token-streaming`** — Issue #22 only  

Merge whichever is ready first; do not bundle them.
