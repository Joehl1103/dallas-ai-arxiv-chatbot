# Method A vs Method B — Demo metrics (paste into PPT notes)

**Source run:** `compare_ask_paths.py --suite demo-ab` after dual ingest of DPR (`2004.04906`) + RAG (`2005.11401`).  
**Answer model:** `qwen2.5:7b` · **Judge:** `llama3.1:8b`  
**Screenshot deck:** [demo-ab-ppt-snapshots.html](demo-ab-ppt-snapshots.html) (open in browser → capture each 1280×720 frame)

## Hypothesis

| Type | Method | Why |
|------|--------|-----|
| **Broad** | **A** (Naive RAG, 1200/200 section chunks) | Wider context for synthesis |
| **Boundary** | **B** (sentence ± 2 window) | Recovers spans split by A’s fixed cut |

## Suite summary

| Metric | Value |
|--------|------:|
| Hypothesis match rate | **75%** (threshold 75% · passed) |
| Broad → A win rate | **100%** (2/2) |
| Boundary → B win rate | **50%** (1/2) |
| Questions | 4 (D1–D4) |

## Scorecard

| ID | Type | Question (short) | Exp | Act | A score | B score | A Σ | B Σ | Match |
|----|------|------------------|-----|-----|--------:|--------:|----:|----:|-------|
| D1 | broad | Compare DPR vs RAG: problem, retrieval, results | A | **A** | 0.786 | 0.784 | 2.8 | 2.5 | Yes |
| D2 | broad | What problems do DPR & RAG address; how approaches differ | A | **A** | 0.736 | 0.780 | 1.8 | 1.3 | Yes |
| D3 | boundary | LotR / Sala Baker synonym example in DPR intro | B | **A** | 0.793 | 0.760 | 3.0 | 3.0 | No (tie→A) |
| D4 | boundary | In-batch: batch size ↑ + single BM25 hard-neg | B | **B** | 0.835 | 0.880 | 2.6 | 2.8 | Yes |

Judge Σ = groundedness + context relevance + answer relevance (each 0–1).

## Full questions

**D1 (broad → A won)**  
Compare how DPR and RAG approach open-domain question answering across problem statement, retrieval, and reported results.

**D2 (broad → A won)**  
What problems do dense passage retrieval and retrieval-augmented generation papers address, and how do their overall approaches differ?

**D3 (boundary → tie, A awarded)**  
In the DPR introduction, what concrete question-and-context example (including the Lord of the Rings villain) do the authors use to show that dense encodings can match synonyms or paraphrases that share no tokens?

**D4 (boundary → B won · proof case)**  
In DPR in-batch negative training, what happens to accuracy as batch size grows, and what do the authors find when adding a single BM25 hard-negative passage that does not contain the answer?

## D4 detail (best PPT proof slide)

| | Method A | Method B |
|--|----------:|----------:|
| Top retrieval score | 0.835 | **0.880** |
| Groundedness | 0.8 | **1.0** |
| Context relevance | **1.0** | 0.8 |
| Answer relevance | 0.8 | **1.0** |
| **Judge Σ** | 2.6 | **2.8** |

**Talking line:** Fixed-character chunking can split “batch size grows” from the BM25 hard-negative finding; sentence-window retrieves the local span and neighbors — Method B wins on both retrieval score and judge sum.
