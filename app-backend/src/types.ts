// The HTTP contract types for the chat endpoint. Kept in one file so the
// frontend can later share a single definition of the response shape.

// One cited source returned alongside an answer.
export interface Source {
  n: number // citation number, matches the [n] markers in `answer`
  title: string // paper / document title
  section: string // section the snippet came from
  text: string // the snippet text
}

// Token + cost accounting for one chat turn. Zeroed until the agent service
// reports real usage.
export interface Usage {
  input_tokens: number
  output_tokens: number
  cost_usd: number
}

// The full response body for POST /api/chat.
export interface AskResponse {
  answer: string // the assistant's answer, may contain [n] citation markers
  sources: Source[] // the sources backing the answer
  usage: Usage // token + cost accounting
  trace_id: string // id for correlating this turn in logs/traces
}

// The request body for POST /api/chat, as the frontend sends it. `history`
// is accepted but not yet forwarded to the agent service — carrying
// conversational context is an agent-side feature for a later iteration.
export interface ChatRequest {
  query: string
  history?: unknown[]
  user_id?: string
}

// The request body for POST /api/ingest. Omitting `arxiv_ids` lets the agent
// service fall back to its default paper set. This shape will evolve when
// manual PDF/HTML ingestion replaces arXiv-id-based ingestion.
export interface IngestRequest {
  arxiv_ids?: string[]
  force?: boolean
}

// The error body for 4xx/5xx responses. `hint` carries an actionable next
// step when one exists (e.g. "ingest papers first").
export interface ErrorResponse {
  error: string
  hint?: string
}
