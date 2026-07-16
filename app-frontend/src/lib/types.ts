// The HTTP contract types for the chat endpoint. These mirror the backend's
// `backend/src/types.ts` exactly so the two sides share one definition of the
// request and response shapes. If the backend contract changes, change it here
// too.

export type Role = "user" | "assistant";

// One cited source returned alongside an answer. `chunk_id`, `score`, and
// `arxiv_id` are optional because the current backend contract (see
// app-backend/src/server.ts's narrowSource) strips them before the response
// reaches the frontend — the agent service computes them, but /api/chat only
// forwards the trimmed { n, title, section, text } shape today. They're
// typed here so the Source dialog can show them the moment the backend
// contract widens, without another type change; until then, UI that reads
// them must degrade gracefully rather than assume they exist.
export interface Source {
  n: number; // citation number, matches the [n] markers in `answer`
  title: string; // paper / document title
  section: string; // section the snippet came from
  text: string; // the snippet text
  chunk_id?: string; // id of the retrieved chunk, if the backend forwards it
  score?: number; // cosine similarity score, if the backend forwards it
  arxiv_id?: string; // source paper's arXiv id, if the backend forwards it
}

// Token + cost accounting for one chat turn. Zeroed in the mock.
export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

// One chat turn as rendered in the UI. `status` tracks render state for the
// pending/error UI. `sources` holds the citations for an assistant turn
// (absent or empty for user turns).
export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  status?: "pending" | "done" | "error";
  sources?: Source[];
  // Specific error text to show instead of the generic fallback, e.g. the
  // empty-corpus message ("No papers are ingested yet..."). Only set when
  // status is "error"; absent means the UI falls back to a generic message.
  errorMessage?: string;
}

// The request body sent to the backend POST /api/chat endpoint.
export interface AskRequest {
  query: string;
  history: ChatMessage[];
  user_id: string;
}

// The full response body returned by POST /api/chat.
export interface AskResponse {
  answer: string; // the assistant's answer, may contain [n] citation markers
  sources: Source[]; // the sources backing the answer
  usage: Usage; // token + cost accounting
  trace_id: string; // id for correlating this turn in logs/traces
}

// The request body sent to the backend POST /api/ingest endpoint. Omitting
// `arxiv_ids` makes the agent service fall back to its default paper set.
export interface IngestRequest {
  arxiv_ids?: string[]; // arXiv IDs to ingest, e.g. "2004.04906"
  force?: boolean; // re-ingest papers that are already indexed
}

// The full response body returned by POST /api/ingest (the backend echoes the
// agent service's ingest result verbatim).
export interface IngestResponse {
  requested: string[]; // the IDs the agent was asked to ingest
  indexed: string[]; // IDs newly indexed by this call
  skipped_already_indexed: string[]; // IDs skipped because already indexed
  papers_loaded: number; // papers fetched and parsed this call
  total_sections: number; // sections extracted across loaded papers
  total_chunks: number; // chunks embedded across loaded papers
  vector_size: number; // embedding dimension of the vector store
}

// One paper as returned by GET /api/corpus: real arXiv metadata merged with
// real indexed status. This is the ONLY paper-shaped data the frontend
// holds — there is no separate bare-id list. `title`/`abstract`/`authors`/
// `published` come back empty/[] if the agent's arXiv fetch failed (see
// agent-service's graceful-degradation contract); UI must handle that.
export interface CorpusPaper {
  arxiv_id: string;
  title: string;
  abstract: string;
  authors: string[];
  published: string;
  indexed: boolean; // real Qdrant-indexed status, not a guess
}

// The full response body returned by GET /api/corpus.
export interface CorpusResponse {
  papers: CorpusPaper[];
}
