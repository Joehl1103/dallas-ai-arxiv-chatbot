// lib/arxiv-ids.ts

// The seed corpus. Mirrors the agent service's DEFAULT_ARXIV_IDS; this list
// is a placeholder until the app grows real PDF/ID input or a backend route
// that lists the ingested corpus with titles/descriptions. Shared by the
// ingest page (papers to ingest) and the chat page's reference sidebar
// (papers in the corpus) so both read the same source of truth.
export const HARDCODED_ARXIV_IDS = [
  "2004.04906",
  "2002.08909",
  "2005.11401",
  "2007.01282",
  "2310.11511",
];
