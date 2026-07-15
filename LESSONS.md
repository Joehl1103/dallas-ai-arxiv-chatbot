# Lessons Learned

Engineering lessons from building ArXivRAG, recorded as they happened.
Format: Symptom → Root cause → Fix → Principle.

---

## 1. Unbounded input crashed the embedding pipeline

**Category:** Application design / context management

**Symptom:** `POST /ingest/sentence-window` returned 500 mid-run; Ollama error:
*input length exceeds context length*.

**Root cause:** The sentence splitter assumed sentence-shaped text. Paper sections
without sentence punctuation (tables, math derivations, references) passed through
as single multi-thousand-character "sentences," exceeding the embedding model's
token window. Method A never hit this — its chunker enforces a hard 1200-char
bound; Method B trusted its input.

**Fix:** Length guard in the splitter — oversized sentences are hard-split at a
configurable cap (`EMBED_MAX_SENTENCE_CHARS`, settings-driven). The cap is chosen
at ~1000 chars for retrieval granularity; the crash-prevention ceiling is far
higher (context_tokens × ~3 chars/token for scientific text × 0.9 safety margin —
e.g. ~5,500 chars at a 2048-token window, ~22,000 at 8192).
<!-- TODO: replace with the actual context length from `ollama show nomic-embed-text` -->

**Principle:** Never trust input length at a system boundary — enforce bounds where
data enters, not where it fails. Model limits are counted in tokens; application
code measures characters; any char-based cap is a proxy and needs a safety margin.
There are two ceilings: what the model *accepts* (technical) and what produces
useful embeddings (quality) — design to the lower one.

---

## 2. Ingestion crashed halfway — and the re-run just worked

**Category:** Pipeline design / idempotency

**Symptom:** The sentence-window ingestion failed partway through five papers
(lesson 1). On re-run after the fix, already-processed papers were skipped and the
pipeline resumed from the casualty. No cleanup, no duplicates.

**Root cause (of the good behavior — this one we designed in):** Ingestion is an
ETL: the expensive transform (parse → chunk → embed) happens *before* the load
into Qdrant. Two separate guards make re-running safe:

1. **Correctness guard — storage cannot duplicate.** Chunk IDs are deterministic
   (`uuid5` derived from paper ID + chunk position), and Qdrant writes are
   *upserts* — insert if the ID is new, overwrite if it exists. Same chunk always
   lands on the same point. Upsert alone would not be enough: with random `uuid4`
   IDs, every re-run would write to fresh IDs and duplicate everything.
2. **Performance guard — don't redo the expensive transform.** A `paper_exists()`
   check at the top of the pipeline skips papers already indexed (unless
   `force=true`). Removing it would not create duplicates — it would silently
   re-download, re-chunk, and re-embed identical data, wasting minutes of compute
   to write vectors that already exist.

**Principle:** Unlike a relational database, a vector store has no declarative
`UNIQUE` constraints — integrity responsibility moves from the schema into
application code, here encoded into the ID itself. Design idempotency into the
write path (deterministic IDs) and place the skip-check *before* the expensive
transform, not at the database — the DB constraint fires last; the cost is
incurred first. Idempotent ingestion is also your crash-recovery story for free:
a failed run resumes by re-running it.

---

## 3. Structure the data before you chunk it

**Category:** Data preparation / pipeline layering

**Symptom:** Section extraction produced massively inflated, overlapping sections —
"6 Conclusion" weighed 63,162 chars because it contained the References and every
appendix. Parent sections duplicated all their subsections. The corpus was ~4×
its true size (479,719 chars vs ~120K real), and every downstream stage —
chunking, embedding, retrieval — faithfully processed the duplicates.

**Root cause:** The chunking and embedding stages were fine. The defect was one
layer earlier: the parser (unstructured → structured conversion) extracted
sections by walking siblings from each heading, which broke on nested and
mis-nested HTML. Garbage flows downhill: a structuring bug becomes a chunking
bug becomes a retrieval bug, while every downstream stage looks innocent.

**Fix:** Extraction rule changed from "grab siblings until the next heading"
(depends on the tree being shaped as hoped) to "each `<section>` owns only its
direct content; nested sections own theirs" — making double-counting impossible
by construction, the same philosophy as deterministic IDs.

**Principle:** Before any chunking, convert unstructured input into the best
structured representation available, and verify it (section sizes, containment
checks) as its own pipeline stage. This is the medallion pattern (bronze raw →
silver structured → gold consumable): our raw ar5iv HTML is bronze, PaperDocument
is silver, chunks+vectors are gold — and both of this week's bugs were
silver-layer defects. A homogeneous source (one manual format) can be structured
into a fixed schema; a heterogeneous source (every paper different) gets the
generic structure all documents share (title, sections, paragraphs). There is no
universal PDF structurer — GROBID/TEI for scholarly work, Docling/unstructured.io
for general documents are approximations — so prefer sources that never lost
their structure (HTML from LaTeX) over reconstructing structure PDF destroyed.

---

## Prediction — A/B eval on the clean index (written 2026-07-08, BEFORE running)

Recorded before executing `/evaluate/compare` on the rebuilt, junk-free,
duplicate-free index (papers: 339 points, sentence-window: 2,407 points).
Baseline for comparison: June runs on the dirty index, where Method A ranked
ahead and Method B looked consistently weak.

1. **Groundedness improves most** of the three judge metrics.
2. **Method B gains more** from the cleanup than Method A.
3. **The ranking FLIPS:** Method B overtakes Method A.

**Because:** the junk had no sentence boundaries, so B's sentence-level index
was proportionally more poisoned than A's fixed-size chunks — cleaning the data
helps B disproportionately.

4. **Sub-prediction (Hiral):** B's advantage shows most on complex/multipart
   questions. **Counter-prediction (Claude):** the opposite — B wins narrow
   factual lookups; A wins broad synthesis questions, because five expanded
   sentence-windows give fragmented context versus A's coherent 1,200-char
   blocks. The per-question records will arbitrate.

*(Results and verdict to be appended below after the run — including whether
the June "B was never very good" impression was a real property of
sentence-window retrieval or an artifact of the dirty index.)*

### Verdict (three runs later)

Three eval runs: two on the refs-indexed corpus (an accidental but invaluable
**noise-floor measurement** — identical system, scores drifted up to ±0.11 on
groundedness, ±0.03 on context relevance from LLM-judge nondeterminism alone),
one after filtering References/Acknowledgments at ingestion.

- **Prediction 3 (flip): WRONG.** A stayed marginally ahead on every judge
  metric — but every gap (≤0.09) sat within the noise floor. Honest verdict:
  **tie**. A is the default by parsimony (~7× cheaper indexing), not victory.
- **Predictions 1–2: UNMEASURABLE.** The June judge scores were never saved.
  *An unsaved baseline is a lost experiment* — all eval JSONs are committed now.
- **Sub-predictions (both of us): unproven at n=10.** Per-question-type routing
  claims need a bigger question set.
- **What actually moved:** the References filter raised context relevance
  beyond the noise floor (A: 0.38→0.46, B: 0.29→0.42), and Q1 — which had
  scored 0.0 across the board twice, with 3/5 retrieved chunks coming from the
  bibliography — went to A: 0.8/0.0/0.8 and B: 1.0/0.8/1.0, sources now from
  the Introduction. References sections are retrieval honeypots: keyword-dense,
  content-free.
- **The judge got caught lying twice:** a verifiably correct answer scored
  answer-relevance 0.0 (run 1, Q2); and in run 3, Q6 Method A misread Table 5
  (a DPR training ablation) as a DPR-vs-BM25 comparison — factually wrong —
  and received the same near-perfect scores as Method B's correct answer.
  LLM judges verify *alignment*, not *logic*; human gold labels are not optional.

**Principle:** pre-register predictions, save every baseline, measure your
judge's noise floor before trusting any delta, and read the sources of failing
records — the failure mode is usually written there.

---

## 4. Gate thresholds are per-index properties, not constants

**Category:** Guardrails / measurement

**Symptom:** Input gates (greeting heuristic + retrieval-score threshold) were
built with thresholds measured on Method A's collection (in-corpus ≥0.573,
nonsense ≤0.489 → bands 0.50/0.55). Applied unchanged to Method B, the gate
let "How do transformers work?" (0.628 on B) through to full generation —
the exact question the gate exists to catch.

**Root cause:** cosine-similarity scales shift with the indexed text's
granularity. Method B (sentence embeddings) scores everything higher:
nonsense ≤0.522, boundary 0.628–0.633, in-corpus ≥0.730. One threshold pair
cannot serve two indexes.

**Fix:** per-method threshold pairs in settings (A: 0.50/0.55, B: 0.55/0.70),
gate function takes thresholds as parameters (pure, caller supplies), and the
`/debug/retrieval-score` dry-run endpoint reports the pair actually applied —
after first being caught reporting A's numbers while applying B's (an
instrument must not lie about its own configuration).

**Bonus finding nobody predicted:** Method B's score distribution *separates
cleanly* (gaps between all three clusters); Method A's overlaps — a genuine
in-corpus question (0.573) scores below a boundary question (0.606), so no
threshold can fully separate them on A. Sentence-window embeddings are more
gate-able even though answer quality tied. The A-vs-B ledger now reads:
A wins indexing cost, tie on answers, B wins gate separation.

**Design decision (recorded, not accidental):** gray-zone questions get a
conservative refusal with rephrase guidance instead of an LLM answerability
check — simpler, free, revisit if users report false refusals. Note: Gate 2
now sits inside the eval path, so eval runs before/after this commit are not
strictly comparable.

**Principle:** any threshold on a learned score is an empirical property of a
specific index + embedder — measure it there, store it in settings, re-measure
when either changes. And test the instrument as hard as the system: a dry-run
endpoint that misreports its config invalidates every conclusion drawn from it.

---

## 5. Intermittent /ask 500s - Ollama client churn in Docker (PR #36)

**Category:** Infrastructure / provider layer

**Symptom:** In Docker Compose, POST /ask returned intermittent 500s (200 / 500 / 200 / 500 on repeat). Forcing empty retrieval returned a clean 200 - not an empty corpus issue. Traceback died at Ollama connect, before Qdrant.

**Root cause:** Each request built a new ollama.Client (no reuse). Under concurrent load, TCP connection churn caused sporadic ConnectionError. A blanket except Exception: pass in embed() swallowed those errors and fell through to a legacy API path that also failed - surfacing as opaque 500s instead of a clear provider error.

**Fix (agent-service only - no changes to app-backend or app-frontend):**

| ID | Change | File |
|----|--------|------|
| 2A | @lru_cache on shared Ollama provider | app/providers/factory.py |
| 2B | Re-raise network/httpx errors; only swallow non-network for legacy API fallback | app/providers/ollama.py |
| 2C | Client(host=..., timeout=...) + OLLAMA_TIMEOUT_SECONDS (default 120) | ollama.py, settings.py, .env.example |
| - | GET /papers - read-only corpus snapshot (paper_count, arxiv_ids, titles) for UI status | main.py, vectorstore.py |

**Principle:** Connection pools and cached clients belong at the provider factory, not per request. Never blanket-catch exceptions at an external-service boundary - distinguish retryable API-shape fallbacks from fatal connectivity failures. Expose corpus state with a cheap read endpoint instead of overloading summary or chat routes.

**Reference:** https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/pull/36

---

## 6. Better chat answers came from stable retrieval — not a new endpoint

**Category:** Retrieval / agentic RAG / streaming (#22)

**Symptom:** Same chat question sometimes hedged (“context doesn’t say…”) and
sometimes cited the right papers/sections. A curl retest on `/ask/stream` looked
better than an earlier UI turn. Easy to blame “streaming” or “the UI.”

**Root cause:** Vector search is **query-sensitive** — the exact search string
decides which chunks win. The agent (local `qwen2.5:7b`) could rewrite that
string before calling the corpus tool. A bad rewrite → wrong chunks → hedging
answer. The UI and the retest used the **same** path (`/ask/stream`); outcomes
differed because retrieval input was unstable.

**What we changed (simple version):**

1. **Always keep what you typed**  
   Search with the user’s original question every time. If the agent also
   rewrites the query, that rewrite is only an *extra* search — it cannot
   replace your wording.

2. **Automatic query expansion (no paper list)**  
   Think of this as a second Google query we add ourselves.  
   - If you ask *how / train / learn…*, we also search with generic training
     words (method, loss, positives/negatives, in-batch, …).  
   - If you ask *compare / differ…*, we also search with compare words
     (problem statement, retrieval, results, …).  
   Then we **merge** hits and keep the best chunks.  
   No hardcoded arXiv IDs or “these 5 papers only” in the system prompt.

3. **Same stream path, same tool**  
   Chat is still:  
   ` /ask/stream → agent decides → corpus RAG tool → stream tokens `  
   We did **not** switch to a different API to “fix quality.” We made
   retrieval less dependent on the small model’s rewrite luck.  
   (Separately: Ollama token streaming was fixed so pieces aren’t dropped;
   stream was wired through the agent+tool instead of Naive-RAG-only.)

**Principle:** In agentic RAG, “decide to call the tool” and “what string to
retrieve with” are different jobs. Don’t let an unreliable rewrite be the
*only* retrieval query — anchor on the user question, optionally expand with
deterministic, corpus-agnostic terms, and merge.

**Where:** `feat/token-streaming` worktree (`ArXivRAG-streaming`) —
`retriever.py` (expand + merge), `stream_bridge.py` / `corpus_qa.py` (keep user
query), `/ask/stream` via `iter_ask_via_graph_events`.

