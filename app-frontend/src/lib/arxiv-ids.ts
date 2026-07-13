// lib/arxiv-ids.ts

// One paper in the seed corpus: its arXiv id and display title.
export interface CorpusPaper {
  arxivId: string;
  title: string;
}

// The seed corpus. Mirrors the agent service's DEFAULT_ARXIV_IDS. The titles
// here are an INTERIM hardcoded fixture — the frontend has no backend route
// that returns real paper metadata yet. Dynamic fetching from arXiv (title,
// abstract, authors, indexed status) is tracked in issue #65, which will
// replace this map. Until then, the reference sidebar shows these titles so
// it reads as papers rather than bare ids.
export const CORPUS_PAPERS: CorpusPaper[] = [
  { arxivId: "2004.04906", title: "Dense Passage Retrieval for Open-Domain Question Answering" },
  { arxivId: "2002.08909", title: "REALM: Retrieval-Augmented Language Model Pre-Training" },
  { arxivId: "2005.11401", title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks" },
  { arxivId: "2007.01282", title: "Leveraging Passage Retrieval with Generative Models for Open Domain QA" },
  { arxivId: "2310.11511", title: "Self-RAG: Learning to Retrieve, Generate, and Critique through Self-Reflection" },
];

// The flat id list, kept for the ingest page (which seeds ingestion by id and
// has no need for titles). Derived from CORPUS_PAPERS so both stay in sync.
export const HARDCODED_ARXIV_IDS = CORPUS_PAPERS.map((paper) => paper.arxivId);
