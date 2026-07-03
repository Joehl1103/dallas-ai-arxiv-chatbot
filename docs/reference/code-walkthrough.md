# ArXivRAG - Code Walkthrough (read this on your own)

This explains every file in `backend/app` that exists today. It is written for you,
the project owner, not for an expert. Each section is: **concept first (what + why)**,
then **the actual lines that matter**.

The whole app is two journeys:
- Journey 1: `/ingest` - put a paper "on the shelf".
- Journey 2: `/ask` - ask a question and get a grounded answer with citations.

Mental model (a library):
- A paper = a book.
- A chunk = one page torn out of the book.
- An embedding = a numeric "meaning fingerprint" of that page (a list of ~768 numbers).
- Qdrant = the shelf that stores pages by their fingerprint, so we can find similar ones fast.
- The LLM (Ollama) = the librarian who reads the pages we hand them and writes an answer.

---

## File map

```
backend/app/
  settings.py            # configuration (which models, which URLs)
  providers/
    base.py              # the "shape" every model provider must have (interface)
    ollama.py            # the real provider that talks to your local Ollama
    factory.py           # picks which provider to use
  ingest/
    models.py            # data shapes for a parsed paper
    loader.py            # download + parse a paper into sections
    pipeline.py          # chunk -> embed -> store  (Journey 1), skips already-indexed papers
  vectorstore.py         # all Qdrant calls (+ paper_exists, list_indexed_arxiv_ids)
  summary_store.py       # durable SQLite key-value store for computed summaries
  analytics.py           # corpus insights: shared datasets/baselines across papers
  metrics.py             # in-process request metrics (counts, latency, cache hits)
  system_metrics.py      # live host CPU/RAM (psutil) + GPU (nvidia-smi) snapshot
  agents/
    retriever.py         # turn a question into matching chunks (Journey 2, step 1)
    qa.py                # turn chunks into a cited answer (Journey 2, step 2)
    summarizer.py        # terse 5-field paper summary (retrieve + extract per field)
  main.py                # the API endpoints (the front door)
```

Read order for understanding: `settings -> providers -> ingest -> vectorstore -> agents -> main`.

---

## 1. `settings.py` - configuration

**Concept.** One place that says "use Ollama, use model `qwen2.5:7b`, embeddings model
`nomic-embed-text`, talk to Ollama at `localhost:11434`." Values can be overridden by a
`.env` file so you never hardcode them.

**The lines:**

```6:16:backend/app/settings.py
class Settings(BaseSettings):
    llm_provider: str = "ollama"
    ollama_base_url: str = "http://localhost:11434"
    llm_model: str = "qwen2.5:7b"
    embed_model: str = "nomic-embed-text"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="",
        extra="ignore",
    )
```
- `BaseSettings` (from pydantic) auto-reads matching names from your `.env` file.
- The `= "ollama"` etc. are defaults used when `.env` doesn't override them.

```19:21:backend/app/settings.py
@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
```
- `@lru_cache(maxsize=1)` means "build this once, then reuse the same object forever."
  Without it, every call would re-read the `.env` file. This is a tiny performance cache.

---

## 2. `providers/base.py` - the interface

**Concept.** This defines the *shape* (the contract) of any model provider, without saying
how it works. Think of it as a job description: "an LLM provider must be able to
`generate(prompt) -> text`; an embedding provider must `embed(texts) -> vectors`." This lets
us swap Ollama for OpenAI later without changing the rest of the code.

```4:11:backend/app/providers/base.py
class LLMProvider(Protocol):
    def generate(self, prompt: str) -> str:
        """Generate a text response for a prompt."""


class EmbeddingProvider(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]:
        """Generate embedding vectors for input texts."""
```
- `Protocol` = "anything with these methods counts as this type." No inheritance needed.
- `embed` returns `list[list[float]]`: a list of vectors, one vector per input text.

---

## 3. `providers/ollama.py` - the real model client

**Concept.** This is the only file that actually talks to your local Ollama server. It
implements both jobs from `base.py`: `generate` (LLM) and `embed` (embeddings).

```10:18:backend/app/providers/ollama.py
class OllamaProvider(LLMProvider, EmbeddingProvider):
    def __init__(self, base_url: str, llm_model: str, embed_model: str) -> None:
        self._client = Client(host=base_url)
        self._llm_model = llm_model
        self._embed_model = embed_model

    def generate(self, prompt: str) -> str:
        response = self._client.generate(model=self._llm_model, prompt=prompt)
        return str(response.get("response", "")).strip()
```
- `__init__` stores the connection + which models to use.
- `generate` sends the prompt to Ollama and pulls the text out of the `"response"` field.

```20:42:backend/app/providers/ollama.py
    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []

        # Preferred modern API.
        try:
            response = self._client.embed(model=self._embed_model, input=texts)
            embeddings = _extract_embeddings(response)
            if embeddings:
                return embeddings
        except Exception:
            # Fall through to compatibility API below.
            pass
        ...
```
- It tries the newer `embed()` call first; if that fails (older Ollama), it falls back to
  the one-at-a-time `embeddings()` call. This is defensive coding so it works across versions.

---

## 4. `providers/factory.py` - the chooser

**Concept.** The rest of the code never says "use Ollama." It says "give me *the* LLM" and
this factory decides which one based on `settings.llm_provider`. Today only Ollama exists,
so adding OpenAI later means adding one `if` branch here - nothing else changes.

```15:26:backend/app/providers/factory.py
def get_llm() -> LLMProvider:
    settings = get_settings()
    if settings.llm_provider.lower() == "ollama":
        return _build_ollama_provider()
    raise ValueError(f"Unsupported LLM_PROVIDER: {settings.llm_provider}")


def get_embedder() -> EmbeddingProvider:
    settings = get_settings()
    if settings.llm_provider.lower() == "ollama":
        return _build_ollama_provider()
    raise ValueError(f"Unsupported LLM_PROVIDER: {settings.llm_provider}")
```
- `get_llm()` is called whenever we need to generate text; `get_embedder()` whenever we need
  vectors. Both currently return the same Ollama object.

---

## 5. `ingest/models.py` - the paper data shapes

**Concept.** Defines what a parsed paper looks like in memory, so the rest of the code has a
predictable structure to work with.

```4:14:backend/app/ingest/models.py
class SectionChunk(BaseModel):
    section_title: str
    text: str


class PaperDocument(BaseModel):
    arxiv_id: str
    title: str
    source_url: str
    sections: list[SectionChunk]
    metadata: dict[str, str] = Field(default_factory=dict)
```
- A `PaperDocument` is the whole paper: its id, title, and a list of `SectionChunk`
  (each section = a title + its text). Note: "section" here, "chunk" comes later in pipeline.

---

## 6. `ingest/loader.py` - download + parse

**Concept.** Given an arXiv id, fetch the paper and turn it into that `PaperDocument` shape.
It tries the clean HTML version first (ar5iv), and falls back to reading the PDF if needed.

Key entry points (you don't need every line here, just the idea):
- `load(arxiv_id)` - load one paper.
- `load_many(arxiv_ids)` - load several.
- `load_arxiv_html()` - parse the ar5iv HTML into sections.
- `load_pdf_fallback()` - if HTML fails, extract text from the PDF with PyMuPDF (`fitz`).

The important takeaway: **after this file runs, a paper is a list of (section_title, text)**,
ready to be chopped into chunks.

---

## 7. `ingest/pipeline.py` - JOURNEY 1 (chunk -> embed -> store)

This is the heart of ingestion. Three sub-steps: chunk, embed, store.

### 7a. Chunking

**Concept.** Sections are too big to embed well, so we cut each section into ~1200-character
pieces that overlap by 200 characters (overlap keeps a sentence from being cut cleanly in
half between two chunks - though, as we discussed, character-based cutting can still split
ideas; that is the known Method A limitation).

```39:70:backend/app/ingest/pipeline.py
def chunk_text(text: str, chunk_size: int = 1200, overlap: int = 200) -> list[str]:
    ...
    normalized = text.strip()
    if not normalized:
        return []

    chunks: list[str] = []
    step = chunk_size - overlap
    for start in range(0, len(normalized), step):
        end = start + chunk_size
        chunk = normalized[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(normalized):
            break
    return chunks
```
- `step = chunk_size - overlap` = 1000. So chunk 1 is chars 0-1200, chunk 2 is 1000-2200, etc.
  The 200-char overlap is the shared region between neighbors.

### 7b. Building chunk records with stable IDs

```73:97:backend/app/ingest/pipeline.py
def build_chunks(documents: list[PaperDocument]) -> list[ChunkRecord]:
    ...
    for doc in documents:
        for section in doc.sections:
            section_chunks = chunk_text(section.text)
            for chunk_index, chunk in enumerate(section_chunks):
                stable_key = f"{doc.arxiv_id}:{section.section_title}:{chunk_index}:{chunk[:120]}"
                chunk_id = str(uuid5(NAMESPACE_URL, stable_key))
                records.append(ChunkRecord(...))
```
- The `chunk_id` is a `uuid5` built from the paper id + section + index + text start.
- **Why this matters for "don't index twice":** the same paper produces the *same* ids every
  time, so re-ingesting overwrites instead of duplicating. (It still wastes time re-embedding
  though - that is the feature we'll build next.)

### 7c. The full ingest function

```100:164:backend/app/ingest/pipeline.py
def ingest_arxiv_ids(arxiv_ids: list[str]) -> dict[str, int]:
    documents = load_many(arxiv_ids)          # 1) download + parse
    chunk_records = build_chunks(documents)   # 2) chunk
    ...
    embeddings = _embed_in_batches(embedder, texts, batch_size=32)   # 3) embed
    ...
    ensure_collection(vector_size=vector_size)                       # 4) make sure shelf exists
    ...
    points.append(PointStruct(id=record.id, vector=vector, payload={...}))  # 5) build rows
    ...
    for start in range(0, len(points), batch_size):
        upserted += upsert_chunks(batch)                            # 6) store
    ...
    return {"papers_loaded": ..., "total_sections": ..., "total_chunks": ..., "vector_size": ...}
```
- A "point" in Qdrant = `id + vector + payload`. The `payload` is the metadata we get back at
  query time (text, title, arxiv_id, section, chunk_index).
- Embeddings are done in batches of 32 so we don't overload Ollama in one giant call.

---

## 8. `vectorstore.py` - all Qdrant calls

**Concept.** Every database operation lives here so the rest of the code never touches Qdrant
directly. Three jobs: connect, make the collection, store, and search.

```20:22:backend/app/vectorstore.py
@lru_cache(maxsize=1)
def get_qdrant_client() -> QdrantClient:
    return QdrantClient(path=VECTOR_DB_PATH)
```
- `path=...` means embedded mode: Qdrant is just files on disk (`./qdrant_data`), no server.
- `lru_cache` again = open the database connection once and reuse it.

```25:39:backend/app/vectorstore.py
def ensure_collection(vector_size: int) -> None:
    if vector_size <= 0:
        raise ValueError("Vector size must be a positive integer.")

    client = get_qdrant_client()
    if client.collection_exists(COLLECTION_NAME):
        return

    client.create_collection(
        collection_name=COLLECTION_NAME,
        vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
    )
```
- A "collection" = a table for vectors. `distance=COSINE` = how we measure "similar" (the
  angle between two fingerprints). Created once; if it exists we return early.

```56:87:backend/app/vectorstore.py
def search_chunks(
    query_vector: list[float],
    limit: int,
    arxiv_id: str | None = None,
) -> list[ScoredPoint]:
    ...
    if arxiv_id:
        query_filter = Filter(must=[FieldCondition(key="arxiv_id", match=MatchValue(value=arxiv_id))])

    client = get_qdrant_client()
    response = client.query_points(
        collection_name=COLLECTION_NAME,
        query=query_vector,
        query_filter=query_filter,
        limit=limit,
        with_payload=True,
        with_vectors=False,
    )
    return list(response.points)
```
- This is the actual similarity search: "find the `limit` closest stored vectors to
  `query_vector`." The optional `arxiv_id` filter restricts the search to one paper.
- `with_payload=True` = also return the stored text/metadata; `with_vectors=False` = don't
  bother returning the big number arrays (we don't need them at query time).

---

## 9. `agents/retriever.py` - JOURNEY 2, step 1 (question -> chunks)

**Concept.** Turn the user's question into the same kind of fingerprint, then ask Qdrant for
the closest chunks. Output is a clean list of `RetrievedChunk` objects.

```45:62:backend/app/agents/retriever.py
    normalized_query = query.strip()
    if not normalized_query:
        return []

    query_vectors = get_embedder().embed([normalized_query])    # 1) embed the question
    ...
    query_vector = query_vectors[0]
    ...
    hits = search_chunks(query_vector=query_vector, limit=k, arxiv_id=arxiv_id)  # 2) search
    chunks = [_to_retrieved_chunk(hit.id, hit.score, hit.payload) for hit in hits]
    return chunks[:k]
```
- Step 1 and step 2 mirror ingestion exactly: same embedder, same vector space. That is *why*
  retrieval works - question and chunks are measured with the same ruler.

```65:75:backend/app/agents/retriever.py
def _to_retrieved_chunk(point_id, score, payload) -> RetrievedChunk:
    raw_payload = payload or {}
    return RetrievedChunk(
        chunk_id=str(point_id),
        score=float(score),
        text=str(raw_payload.get("text", "")),
        title=str(raw_payload.get("title", "")),
        arxiv_id=str(raw_payload.get("arxiv_id", "")),
        section=str(raw_payload.get("section", "")),
        chunk_index=int(raw_payload.get("chunk_index", -1)),
    )
```
- Just reshapes Qdrant's raw result into our tidy `RetrievedChunk`. `score` = how similar
  (higher = closer match).

---

## 10. `agents/qa.py` - JOURNEY 2, step 2 (chunks -> cited answer)

**Concept.** Take the retrieved chunks, paste them into a prompt that forces the LLM to use
only that text and cite it, call the LLM, and return the answer plus the source list.

```37:59:backend/app/agents/qa.py
def answer_question(query: str, k: int = 5, arxiv_id: str | None = None) -> AskResult:
    ...
    chunks = retrieve_chunks(query=query, k=k, arxiv_id=arxiv_id)   # get chunks
    if not chunks:
        return AskResult(answer="I could not find relevant context...", sources=[])

    prompt = _build_grounded_prompt(query=query, chunks=chunks)     # build the prompt
    answer = get_llm().generate(prompt)                            # ask the LLM
    if not answer:
        answer = "I could not generate an answer from the retrieved context."
    return AskResult(answer=answer, sources=_build_sources(chunks)) # return answer + sources
```
- This is the orchestration: retrieve -> prompt -> generate -> package. Read it top to bottom
  and you have the entire Q&A flow.

```62:80:backend/app/agents/qa.py
def _build_grounded_prompt(query: str, chunks: list[RetrievedChunk]) -> str:
    context_blocks = []
    for idx, chunk in enumerate(chunks, start=1):
        context_blocks.append(
            f"[{idx}] title={chunk.title}; arxiv_id={chunk.arxiv_id}; "
            f"section={chunk.section}; chunk_index={chunk.chunk_index}\n{chunk.text}"
        )
    context = "\n\n".join(context_blocks)
    return (
        "You are answering questions about research papers.\n"
        "Use only the context below. If context is insufficient, say so explicitly.\n"
        "Cite every key claim with bracket citations like [1], [2].\n"
        "Do not fabricate details beyond provided context.\n\n"
        f"Question:\n{query}\n\n"
        f"Context:\n{context}\n\n"
        "Answer:"
    )
```
- Each chunk gets a number `[1]`, `[2]`... and the LLM is told to cite those numbers. That
  numbering is what makes the citations in the answer line up with the `sources` list.
- This single prompt is the entire "anti-hallucination" mechanism: it constrains the model to
  the provided text. It is not magic - a bad chunk in means a vague answer out (that is what
  broke the removed Method B).

```83:99:backend/app/agents/qa.py
def _build_sources(chunks: list[RetrievedChunk]) -> list[SourceCitation]:
    sources = []
    for idx, chunk in enumerate(chunks, start=1):
        sources.append(SourceCitation(n=idx, chunk_id=chunk.chunk_id, score=chunk.score, ...))
    return sources
```
- Same numbering as the prompt, so `sources[0].n == 1` matches `[1]` in the answer text.

---

## 11. `main.py` - the API front door

**Concept.** FastAPI maps URLs to functions. Each `@app.post(...)` is a doorbell; when the
frontend rings it, the function runs. This file is thin on purpose - it just validates input
and delegates to the real logic.

```18:27:backend/app/main.py
@app.get("/health")
def health() -> dict[str, str]:
    settings = get_settings()
    return {"status": "ok", "llm_provider": ..., "llm_model": ..., "embed_model": ...}
```
- A trivial "is the server alive + what models am I using" check.

```37:50:backend/app/main.py
@app.post("/ingest")
def ingest(request: IngestRequest | None = None) -> dict[str, int]:
    arxiv_ids = DEFAULT_ARXIV_IDS
    if request and request.arxiv_ids:
        arxiv_ids = request.arxiv_ids
    return ingest_arxiv_ids(arxiv_ids)
```
- If you POST nothing, it uses the 5 default papers. If you POST `{"arxiv_ids": [...]}`, it
  uses yours. Then it hands off to Journey 1 (`ingest_arxiv_ids`).

```62:70:backend/app/main.py
@app.post("/ask", response_model=AskResult)
def ask(request: AskRequest) -> AskResult:
    return answer_question(query=request.query, k=request.k, arxiv_id=request.arxiv_id)
```
- `AskRequest` validates input (query non-empty, `k` between 1 and 20). Then it hands off to
  Journey 2 (`answer_question`). `response_model=AskResult` makes FastAPI shape the JSON reply.

---

## 12. The two journeys end-to-end (tie it together)

INGEST (`POST /ingest`):
```
main.ingest
  -> pipeline.ingest_arxiv_ids
       -> loader.load_many          (download + parse to sections)
       -> pipeline.build_chunks     (sections -> chunks + stable ids)
       -> ollama.embed              (chunks -> vectors)
       -> vectorstore.ensure_collection + upsert_chunks  (store in Qdrant)
```

ASK (`POST /ask`):
```
main.ask
  -> qa.answer_question
       -> retriever.retrieve_chunks
            -> ollama.embed         (question -> vector)
            -> vectorstore.search_chunks  (find closest chunks in Qdrant)
       -> qa._build_grounded_prompt (chunks -> prompt with [1][2] citations)
       -> ollama.generate           (LLM writes the answer)
       -> qa._build_sources         (package citations)
  -> AskResult(answer, sources) back to the caller
```

If you understand these two stacks, you understand the entire current codebase.

---

---

## 13. `summarizer.py` - the /summary feature (built)

**Concept.** A paper summary is a few fixed fields. For each field we (1) retrieve the most
relevant chunks for a targeted query, then (2) ask the LLM to extract ONE concise value from
only those chunks. `datasets_used` and `baselines_compared` come back as comma-separated name
lists (so analytics can compare them); the others are one short sentence.

The `FIELD_SPECS` dict (query + terse instruction per field) IS the feature - change it to
change the summary. `PROMPT_VERSION` (currently "v3") is part of the store key, so bumping it
auto-invalidates old summaries. A field may also set its own `"k"` to widen retrieval when the
answer tends to rank just past the default cutoff - `main_result` uses `k=10` and a results-table
query because DPR's headline number sits in a table that ranks below the setup/dataset sections.

Store-first logic (compute at most once per paper+model+prompt_version):

```python
model = get_settings().llm_model
if not force_refresh:
    stored = get_summary(arxiv_id, model, PROMPT_VERSION)
    if stored is not None:
        return PaperSummary(**stored).model_copy(update={"cached": True})
```
- First call: retrieves + runs the per-field extraction (~50-100s), saves, returns `cached=False`.
- Every later call (any user): returns from the store in ~0s with `cached=True`.
- Grounding guard: when required context is missing, fields output the literal "Not found"
  instead of guessing. `main_result` must name metric + dataset + proposed score + baseline
  score (not a bare number). `method_summary` must describe architecture/training, not
  advantages over baselines.

## 13b. `analytics.py` - corpus insights (built)

**Concept.** Once `datasets_used` is a clean comma list, finding which papers SHARE a dataset
is just splitting + grouping - no LLM needed. `build_corpus_analytics()` reads the stored
summaries for the active model and reports any dataset/baseline used by 2+ papers.

- Names are matched case-insensitively (so "CuratedTREC" == "CuratedTrec").
- Still naive on aliases: "NQ" will not match "Natural Questions" (future improvement).

## 13c. `metrics.py` + `system_metrics.py` - admin analytics (built)

**Concept.** Two different kinds of "usage" data:
- `metrics.py` = what OUR APP did: per-endpoint request counts, latency p50/p95, errors, and
  summary cache hit/miss. Tracked in memory (thread-safe) and filled by a request-timing
  middleware in `main.py` (`@app.middleware("http")`) that times every request automatically.
  These reset on restart (durable history would mean persisting to SQLite - future step).
- `system_metrics.py` = what the MACHINE is doing right now: CPU/RAM via `psutil`, and GPU
  utilization/memory via the `nvidia-smi` command. Both return `{"available": false, ...}`
  if the tool is missing, so the endpoint never crashes.

Served together at `GET /analytics/usage`.

## 14. `summary_store.py` - the durable store (built)

**Concept.** This is a second database, separate from Qdrant, doing a different job:
- Qdrant = vector DB = *similarity* search ("which chunks are relevant?").
- summary_store = SQLite = *exact-key* lookup ("do I already have this paper's summary?").

Built with Python's standard-library `sqlite3` (no external cache library, no Redis). The
data lives in a single file `backend/summary_store.db`.

Key = `arxiv_id::model::prompt_version`, so changing the model or the prompt version
automatically misses old entries (no stale summaries served). `INSERT OR REPLACE` makes
saving idempotent; `delete_summaries_for_paper` invalidates when a paper is re-ingested.

## 15. What the API exposes now

- `GET  /health`   - status + active models
- `POST /ingest`   - idempotent ingestion; body `{arxiv_ids?, force?}`; returns
  `requested / indexed / skipped_already_indexed / ...`
- `POST /ask`      - grounded Q&A with citations
- `POST /summary`  - terse 5-field structured summary; body `{arxiv_id, k?, force_refresh?}`;
  returns the fields + `cached` flag
- `GET  /analytics/corpus` - datasets/baselines shared across 2+ summarized papers
- `GET  /analytics/usage` - admin metrics: request counts/latency/cache-hit + CPU/RAM/GPU

---

## What is NOT built yet (so you're not confused)
- No async ingest job pattern - `/ingest` is currently synchronous (blocks until done).
- Admin metrics are in-memory (reset on restart); no durable history or admin-token auth yet.
- No in-memory/Redis cache layer on top of the SQLite store (not needed at this scale yet).
- No `/papers` listing endpoint yet (corpus state is only via analytics).
- The richer `/v1`-prefixed contract in `ProjectPlan/api-contract-v1.md` is the target shape;
  today's endpoints are at the root (no `/v1` prefix) and are a subset of it.
