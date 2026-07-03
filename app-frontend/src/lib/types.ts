// The HTTP contract types for the chat endpoint. These mirror the backend's
// `backend/src/types.ts` exactly so the two sides share one definition of the
// request and response shapes. If the backend contract changes, change it here
// too.

export type Role = "user" | "assistant";

// One cited source returned alongside an answer.
export interface Source {
  n: number; // citation number, matches the [n] markers in `answer`
  title: string; // paper / document title
  section: string; // section the snippet came from
  text: string; // the snippet text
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
