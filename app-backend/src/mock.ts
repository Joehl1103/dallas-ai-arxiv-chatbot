import type { AskResponse } from "./types"

// The hardcoded mock returned by POST /api/chat this iteration. One place to
// change the fake data. Replaced by the real partner /ask call in iteration 2.
export const MOCK_RESPONSE: AskResponse = {
  answer: "DPR replaces sparse retrieval with dense embeddings... [1]",
  sources: [
    {
      n: 1,
      title: "DPR",
      section: "Method",
      text: "...",
    },
  ],
  usage: {
    input_tokens: 0,
    output_tokens: 0,
    cost_usd: 0,
  },
  trace_id: "mock-000",
}
