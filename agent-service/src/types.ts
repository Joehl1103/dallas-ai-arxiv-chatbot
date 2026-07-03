// The HTTP contract types for the chat endpoint. Kept in one file so the
// frontend can later share a single definition of the response shape.

// One cited source returned alongside an answer.
export interface Source {
  n: number // citation number, matches the [n] markers in `answer`
  title: string // paper / document title
  section: string // section the snippet came from
  text: string // the snippet text
}

// Token + cost accounting for one chat turn. Zeroed in the mock.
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
