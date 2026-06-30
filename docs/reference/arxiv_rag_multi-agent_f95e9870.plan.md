---
name: ArXiv RAG Multi-Agent
overview: Build a local-first, provider-pluggable multi-agent RAG app over a small set of research papers that supports Q&A, cross-paper relation mapping, and gap analysis, with a voice interface, semantic caching, and Langfuse observability - delivered as a polished Next.js + FastAPI demo over two weeks, with a working vertical-slice prototype in the first 2 hours.
todos:
  - id: scaffold
    content: "Scaffold repo: backend (FastAPI), frontend (Next.js), infra/docker-compose (Qdrant, Redis, Langfuse), .env config, provider abstraction (Ollama default)"
    status: pending
  - id: ingest
    content: "Build ingestion pipeline: PDF parse + section-aware chunk + metadata extract + Ollama embeddings + Qdrant (embedded) upsert"
    status: pending
  - id: retrieval-qa
    content: Implement hybrid retrieval + reranking and grounded QA with citations
    status: pending
  - id: multiagent
    content: Build LangGraph orchestrator routing to Retrieval/QA, Relation, and Gap agents with Langfuse tracing per node
    status: pending
  - id: relations
    content: "Relation mapping agent: pairwise similarity + LLM-labeled edges rendered as React Flow graph"
    status: pending
  - id: gaps
    content: "Gap analysis agent: cross-paper clustering + LLM gap report rendered in UI"
    status: pending
  - id: voice
    content: "Voice layer: mic capture -> faster-whisper STT -> agents -> Piper TTS with push-to-talk UI"
    status: pending
  - id: cache
    content: Redis semantic + exact cache with hit/miss metrics and embedding cache
    status: pending
  - id: observability
    content: "Observability dashboard: traces, token/cost/latency, cache hit rate, basic RAG eval scores"
    status: pending
  - id: demo-polish
    content: Seed related papers, provider toggle (OpenAI/Gemini), demo script, README + architecture docs, recorded walkthrough
    status: pending
  - id: prototype-2h
    content: "2-hour vertical slice: embedded Qdrant + /ingest + /ask (cited answer) + Langfuse trace + minimal Next.js chat page (no Docker required)"
    status: pending
isProject: false
---



# ArXiv RAG Multi-Agent Application

## Goals

- Q&A over a small corpus of research papers (with citations to source chunks).
- Cross-paper relation mapping (how papers relate: builds-on, contradicts, shares-method).
- Gap analysis (what is missing / under-explored across the corpus).
- Voice interface (mic -> STT -> agents -> TTS).
- Semantic cache layer + Langfuse observability layer.
- Multi-agent orchestration, demoed thoroughly and visually.

## Agents (5)

1. Orchestrator / Router - classifies intent and routes the query.
2. Retrieval Agent - hybrid search over the vector store.
3. QA / Synthesis Agent - grounded answers with citations.
4. Relation Mapping Agent - finds and labels inter-paper relationships.
5. Gap Analysis Agent - cross-paper synthesis of under-explored areas.

(Voice is an I/O layer, not an agent. Optional later: a Verification/Citation-check agent.)

## Core Principles

- Local-first, zero extra cost by default: Ollama (LLM), local embeddings, faster-whisper (STT), Piper/browser TTS.
- Provider-pluggable: a single `LLMProvider`/`EmbeddingProvider` interface so OpenAI/Gemini/Anthropic can be enabled via env flag with no code rewrite.
- No shortcuts: real vector DB (Qdrant - embedded mode now, same API as a Qdrant server later), real cache (Redis semantic cache), real tracing (Langfuse), real multi-agent graph (LangGraph).
- Minimize setup time: start with zero-infra options (embedded Qdrant, no Docker needed for the prototype); add Docker services only when they buy real value.

## Architecture

```mermaid
flowchart TD
    subgraph client [Next.js Frontend]
        ChatUI[Chat + Voice UI]
        Graph[Relation Graph View]
        Obs[Observability Panel]
    end

    subgraph api [FastAPI Backend]
        Router[Orchestrator Router Agent]
        Ingest[Ingestion Pipeline]
    end

    subgraph agents [LangGraph Multi-Agent]
        Retriever[Retrieval Agent]
        QA[QA Synthesis Agent]
        Relation[Relation Mapping Agent]
        Gap[Gap Analysis Agent]
    end

    subgraph infra [Infra services]
        Qdrant[(Qdrant embedded then server)]
        Redis[(Redis Semantic Cache)]
        Langfuse[(Langfuse Tracing)]
        Ollama[(Ollama Local Models)]
    end

    ChatUI -->|text or audio| Router
    Router --> Retriever --> QA
    Router --> Relation
    Router --> Gap
    Retriever --> Qdrant
    agents --> Ollama
    agents --> Redis
    agents --> Langfuse
    Ingest --> Qdrant
    QA --> ChatUI
    Relation --> Graph
    Gap --> ChatUI
```



## Tech Stack

- Backend: Python + FastAPI, LangGraph for the multi-agent graph, LangChain for loaders/retrievers.
- Models (default local): Ollama. Development default `qwen2.5:3b` (fast on a laptop / CPU, ~2GB); quality upgrade `qwen2.5:7b` or `llama3.1:8b` if a GPU or 16GB+ RAM is available. Embeddings `nomic-embed-text` (Ollama) or `sentence-transformers`. STT `faster-whisper`, TTS Piper (fallback: browser `SpeechSynthesis`). Model choice is behind the provider interface, so swapping sizes is a one-line env change.
- Vector DB: Qdrant in embedded/local mode by default - `QdrantClient(path="./qdrant_data")`, just `pip install qdrant-client`, zero infra and no Docker. Identical client API, so pointing at a Dockerized Qdrant server later (for the dashboard / polished demo) is a one-line URL change.
- Cache: Redis + semantic cache (embedding-similarity lookup for LLM/answer reuse) plus exact-match cache for embeddings.
- Observability: Langfuse (self-hosted via Docker; fallback Langfuse Cloud free tier if no Docker) - traces, token/cost, latency per agent, plus RAG eval scores.
- Relations: NetworkX (in-memory graph) built from embedding similarity + LLM-labeled edges (builds-on / contradicts / shares-method) + citation edges; rendered with React Flow. Centrality + community detection feed the gap analysis. No graph DB needed at this corpus size; Neo4j (GraphRAG) kept as an optional stretch upgrade behind a graph interface.
- Paper parsing: arXiv HTML (ar5iv `ar5iv.org/abs/<id>`) where available for clean, section-structured, math-friendly text; PyMuPDF fallback for arbitrary PDFs. GROBID is an optional later upgrade for best section parsing and reference extraction (extracted references become citation edges in the relation graph).
- Frontend: Next.js (App Router) + Tailwind + shadcn/ui; React Flow for the relation graph; Recharts for observability charts.

## Provider Abstraction (key to local -> cloud)

- `backend/app/providers/base.py`: `LLMProvider`, `EmbeddingProvider`, `STTProvider`, `TTSProvider` protocols.
- `backend/app/providers/{ollama,openai,gemini,anthropic}.py`: concrete adapters.
- Selection via `.env` (`LLM_PROVIDER=ollama|openai|gemini|anthropic`). Anthropic via API key once you confirm access (Claude Pro web sub does not include API access).

## Proposed Repo Layout

- `backend/app/main.py` - FastAPI app, routes (`/ingest`, `/ask`, `/relations`, `/gaps`, `/voice`).
- `backend/app/agents/` - LangGraph nodes: `router.py`, `retriever.py`, `qa.py`, `relation.py`, `gap.py`, `graph.py`.
- `backend/app/ingest/` - loader (ar5iv HTML + PyMuPDF fallback), chunker, metadata extractor, embedder, Qdrant upsert (embedded client).
- `backend/app/relations/graph_builder.py` - NetworkX graph builder (similarity + LLM edges + citations) behind a `RelationStore` interface (Neo4j swap-in later).
- `backend/app/vectorstore.py` - thin wrapper that returns an embedded `QdrantClient` (path) or a server client based on `.env` (`QDRANT_MODE=embedded|server`).
- `backend/app/providers/` - provider adapters.
- `backend/app/cache/semantic_cache.py` - Redis semantic + exact cache.
- `backend/app/observability/langfuse_client.py` - tracing decorators wrapping each agent node.
- `frontend/` - Next.js app: chat, voice control, relation graph, observability dashboard, paper library.
- `infra/docker-compose.yml` - optional later: Redis, Langfuse (+ Postgres), and a Qdrant server (only if you want its dashboard). Not needed for the prototype.
- `data/papers/` - source PDFs.

## Two-Week Phased Plan

### Phase 0 - Day 1: Foundations + 2-Hour Prototype (see below)

- Repo scaffold, embedded Qdrant + vectorstore wrapper, `.env` config, provider abstraction stub (Ollama only). No Docker required yet.

### Phase 1 - Days 2-3: Real Ingestion + Retrieval

- Parsing via ar5iv HTML (preferred) with PyMuPDF fallback, section-aware chunking, metadata (title, authors, abstract, sections, references), embeddings into Qdrant. Hybrid retrieval (vector + keyword) + reranking. (GROBID optional upgrade for reference extraction.)

### Phase 2 - Days 4-6: Multi-Agent Graph

- LangGraph orchestrator routes intent -> Retrieval/QA, Relation, or Gap agent. QA returns grounded answers with citations. Wire Langfuse tracing per node.

### Phase 3 - Days 7-8: Relations + Gap Analysis

- Relation agent: pairwise paper similarity + LLM-labeled relationship edges + citation edges, assembled in NetworkX -> React Flow graph. Gap agent: use graph community/centrality + cluster topics/claims across papers, prompt LLM for under-explored areas, render as a structured report. (Neo4j/GraphRAG optional stretch.)

### Phase 4 - Days 9-10: Voice Layer

- Browser mic capture -> `/voice` (faster-whisper STT) -> agent graph -> TTS (Piper) streamed back. Push-to-talk UI with live transcript.

### Phase 5 - Days 11-12: Cache + Observability Polish

- Redis semantic cache with hit/miss metrics; embedding cache. Observability dashboard: per-query trace, token/cost/latency, cache hit rate, simple RAG eval (faithfulness/relevance) using Langfuse scores.

### Phase 6 - Days 13-14: Demo Polish + Provider Switch

- Seed 5-8 related papers, write demo script, add provider toggle (enable OpenAI/Gemini for speed), record walkthrough, README + architecture docs.

### Optional Stretch Upgrades (only if ahead of schedule)

- GROBID for structured section + reference extraction (richer citation edges).
- Neo4j (GraphRAG) backing the `RelationStore` for persistent multi-hop graph queries.
- Verification/Citation-check agent (6th agent) for answer-grounding rigor.

## Tech Stack Glossary - What Each Component Does and Why

Plain-language role of every moving part, and why it earns its place.

- FastAPI (backend web framework): the HTTP server that exposes our endpoints (`/ingest`, `/ask`, `/relations`, `/gaps`, `/voice`). The Next.js UI and the voice client talk to it over HTTP/JSON. Why: it is async (good for slow LLM calls and streaming), gives automatic request/response validation via Pydantic, and auto-generates interactive API docs at `/docs` - so you can test endpoints without the UI. It is the "brain's front door": receives a question, runs the agents, returns the answer.
- Uvicorn (ASGI server): the process that actually runs the FastAPI app and handles concurrent connections. FastAPI is the framework; Uvicorn is the engine that serves it.
- Pydantic / pydantic-settings (validation + config): defines typed request/response shapes (e.g. an `AskRequest`) and loads configuration from `.env`. Why: catches bad inputs early and centralizes the local-vs-cloud switch.
- Ollama (local model runtime): runs the LLM and embedding models on your machine with no API cost. Why: satisfies "local-first, pay nothing"; we hide it behind the provider interface so OpenAI/Gemini can replace it later.
- Embedding model (e.g. nomic-embed-text): turns text into vectors so similar meanings sit close together. Why: this is what makes semantic search possible - the core of RAG and of the relation graph.
- LLM (e.g. qwen2.5:7b / llama3.1): generates the natural-language answers, labels relationships, and writes the gap report. Why: the reasoning/synthesis engine.
- Qdrant - embedded mode (vector database): stores chunk vectors + their text/metadata and does fast nearest-neighbor search. Why: retrieval needs "find the k most similar chunks"; embedded mode means zero setup now, same API as a server later.
- LangChain (LLM utility library): ready-made loaders, text splitters, and retriever helpers. Why: avoids re-writing boilerplate for chunking and retrieval.
- LangGraph (multi-agent orchestration): models the agents as a graph/state machine - the router decides which agent(s) run, state passes between them. Why: a clean, debuggable way to coordinate 5 agents instead of tangled if/else; integrates with tracing.
- NetworkX (in-memory graph): builds the paper-to-paper relationship graph (nodes = papers, edges = similarity/citation/LLM-labeled relations) and computes centrality/communities. Why: powers relations + feeds gap analysis with no graph-DB setup (Neo4j optional later).
- Redis (cache store): backs the semantic + exact-match cache for answers/embeddings. Why: avoids recomputing expensive LLM/embedding calls; gives a real cache-hit metric to show in observability.
- Langfuse (LLM observability): records a trace per request - inputs, retrieved chunks, outputs, latency, token/cost, eval scores. Why: this is the "observability layer" deliverable; makes the system's behavior visible and demoable.
- faster-whisper (speech-to-text): converts microphone audio to text locally. Why: the input half of the voice agent, no API cost.
- Piper / browser SpeechSynthesis (text-to-speech): converts the answer back to spoken audio. Why: the output half of the voice agent.
- Next.js + React + Tailwind + shadcn/ui (frontend): the visual app - chat, voice control, graph view, dashboard. Why: delivers the "thorough and visual" demo requirement.
- React Flow (graph visualization): renders the NetworkX relations as an interactive node-edge diagram. Why: turns abstract relations into the visual centerpiece.
- Recharts (charts): renders latency/cost/cache-hit/eval charts in the observability panel. Why: visualizes the metrics Langfuse collects.
- PyMuPDF + ar5iv HTML (paper parsing): ar5iv gives clean structured HTML for arXiv papers; PyMuPDF is the PDF fallback. Why: good input text quality is the foundation of good retrieval.

```mermaid
flowchart LR
    User --> NextJS[Next.js UI]
    NextJS -->|HTTP JSON| FastAPI
    FastAPI --> LangGraph[LangGraph agents]
    LangGraph --> Ollama
    LangGraph --> Qdrant
    LangGraph --> NetworkX
    LangGraph --> Redis
    FastAPI --> Langfuse
    Ollama --> EmbedLLM[Embeddings + LLM]
```



## How We Will Work (Learning Mode)

You write the code with Codex; I act as architect/tutor/reviewer. Loop per step:

1. I explain the concept and the design decision (the "why"), kept brief on RAG basics, deeper on multi-agent / eval / observability.
2. I give you a scoped task + a ready-to-use Codex prompt (adapt freely).
3. You build it with Codex; paste back the result or a file path.
4. I review against a checklist, point out bugs/tradeoffs, and we iterate.

Rule: we do not advance to the next step until the current checkpoint passes.

## Learning Path - 2-Hour Prototype (step by step)

Each step lists: Concept -> Your task -> Codex prompt -> Review checklist.

### Step 1: Backend scaffold + provider abstraction

- Concept: why a provider interface (swap local Ollama <-> OpenAI/Gemini without touching agent code); dependency injection via env.
- Task: create `backend/` (FastAPI, `pydantic-settings`, venv, `requirements.txt`), and `app/providers/base.py` + `ollama.py` implementing `LLMProvider.generate()` and `EmbeddingProvider.embed()`.
- Codex prompt: "Create a FastAPI project with a settings module using pydantic-settings reading LLM_PROVIDER, OLLAMA_BASE_URL, etc. Define Python Protocol classes LLMProvider (generate(prompt)->str) and EmbeddingProvider (embed(list[str])->list[list[float]]). Implement OllamaProvider for both using the ollama python client. Add a factory get_llm()/get_embedder() that selects by LLM_PROVIDER."
- Checkpoint: `GET /health` returns ok; a tiny script embeds a string and prints vector length.

### Step 2: Fetch the 5 papers (ar5iv) + parse

- Concept: prefer structured HTML over PDF; section-aware chunking preserves context and improves retrieval; keep metadata (title, arxiv_id, section).
- Task: `app/ingest/loader.py` fetches ar5iv HTML for the 5 IDs, extracts sections to clean text; PyMuPDF fallback.
- Codex prompt: "Write a loader that, given an arXiv id, fetches [https://ar5iv.org/abs/](https://ar5iv.org/abs/)[, parses the HTML with BeautifulSoup into a list of {section_title, text} preserving order, stripping nav/footers. Add a PyMuPDF fallback that extracts text per page. Return a Document with metadata {title, arxiv_id, sections}."](https://ar5iv.org/abs/)
- Checkpoint: prints section titles for all 5 papers; text looks clean (math may be rough - fine).

### Step 3: Chunk + embed + embedded Qdrant

- Concept: embedded Qdrant (`QdrantClient(path=...)`), collection setup, vector size must match embedder, payload stores text+metadata for citations.
- Task: `app/vectorstore.py` (embedded client + collection bootstrap) and `app/ingest/pipeline.py` (chunk -> embed -> upsert). Add `POST /ingest`.
- Codex prompt: "Add a vectorstore module returning an embedded QdrantClient(path='./qdrant_data'), creating a collection 'papers' with the embedder's vector size and COSINE distance. Write an ingest pipeline that chunks each section (~800 tokens, 100 overlap), embeds chunks, and upserts points with payload {text, title, arxiv_id, section}. Expose POST /ingest that runs it for the configured arxiv ids."
- Checkpoint: `/ingest` reports N chunks; Qdrant count > 0.

### Step 4: Retrieval + grounded /ask with citations

- Concept: top-k vector search, prompt assembly with numbered context, forcing citations, returning source chunks for the UI.
- Task: `app/agents/retriever.py` + `app/agents/qa.py`; `POST /ask` returns {answer, sources[]}.
- Codex prompt: "Implement retrieve(query, k=5) doing vector search in Qdrant, and answer(query) that builds a prompt with numbered context chunks, instructs the LLM to answer ONLY from context and cite sources as [n], calls the Ollama LLM, and returns {answer, sources:[{n,title,section,text}]}. Expose POST /ask."
- Checkpoint: ask "What problem does DPR solve?" -> grounded answer citing DPR chunks.

### Step 5: Minimal Next.js chat UI

- Concept: client calls FastAPI; render answer + expandable citations; CORS.
- Task: `frontend/` Next.js page with input, answer area, citation list; enable CORS on FastAPI.
- Codex prompt: "Create a Next.js (App Router, TS, Tailwind) single page with a question input and a send button that POSTs to [http://localhost:8000/ask](http://localhost:8000/ask) and renders the answer plus a collapsible list of cited sources (title, section, snippet). Add a loading state."
- Checkpoint: end-to-end question -> cited answer in the browser.

### Step 6: Observability + cache (wrap the slice)

- Concept: trace each call (inputs, outputs, latency, tokens) in Langfuse; exact-match answer cache as the simplest correct cache before semantic caching.
- Task: `app/observability/langfuse_client.py` decorator on `/ask`; in-process dict/JSON cache keyed by normalized query (Redis later).
- Codex prompt: "Add Langfuse tracing around the /ask flow capturing the query, retrieved sources, final answer, and latency (use env keys, no-op if unset). Add a simple cache that returns a stored answer for an identical normalized query and records cache hits in the trace."
- Checkpoint: a trace appears in Langfuse; repeating a question is a cache hit.

After the prototype, later phases (multi-agent graph, relations, gap analysis, voice, semantic cache, eval) follow the same Concept -> Task -> Prompt -> Review loop.

## The 2-Hour Semi-Prototype (vertical slice, today)

A thin but real end-to-end path proving the architecture, with no Docker dependency:

1. Embedded Qdrant (`QdrantClient(path="./qdrant_data")`) + Ollama running locally. Langfuse via Cloud free tier (or skip and add later).
2. `backend`: FastAPI with `/ingest` (parse 2-3 PDFs -> chunk -> Ollama embeddings -> embedded Qdrant) and `/ask` (retrieve top-k -> Ollama LLM -> grounded answer with citations).
3. Langfuse tracing wrapped around `/ask`; simple in-process/exact-match cache on answers (Redis swap-in later).
4. `frontend`: single Next.js chat page hitting `/ask`, rendering answer + cited chunks.
5. Result: ask a real question about a real paper, get a cited answer, see the trace in Langfuse - the multi-agent/relations/gap/voice features then slot into this skeleton over the two weeks.

## Open Assumptions (correct me if wrong)

- The prototype needs NO Docker: embedded Qdrant + local Ollama + (optional) Langfuse Cloud free tier. Docker only enters later, and only if you want Redis, self-hosted Langfuse, or the Qdrant server dashboard.
- You will provide 3-5 PDFs in `data/papers/`, or I pull a few open arXiv PDFs on a single topic so relations/gaps are meaningful.
- Ollama will be installed locally with one ~7-8B model pulled (this, not the vector DB, is the main setup step).

