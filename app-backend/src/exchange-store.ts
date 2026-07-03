import crypto from "node:crypto"
import type { AgentSourceCitation } from "./agent-client"

// One question-and-answer round trip through /api/chat. The id doubles as the
// response's trace_id, so a client can correlate its turn with stored data.
export interface Exchange {
  id: string
  query: string
  answer: string
  // Full agent citations (arxiv_id, score, chunk_id, ...) — not the narrowed
  // shape the HTTP response exposes — so nothing is lost for future storage.
  sources: AgentSourceCitation[]
  user_id: string
  created_at: string // ISO 8601
}

// The interface is async even though the in-memory implementation is
// synchronous, so a database-backed implementation is a drop-in swap.
// Prisma/Postgres replacement is tracked in GitHub issue #16.
export interface ExchangeStore {
  create(input: Omit<Exchange, "id" | "created_at">): Promise<Exchange>
  get(id: string): Promise<Exchange | undefined>
  list(): Promise<Exchange[]>
}

// Map-backed store. All data is lost on process restart — development and
// validation only.
export function createInMemoryExchangeStore(): ExchangeStore {
  const exchanges = new Map<string, Exchange>()

  return {
    async create(input) {
      const exchange: Exchange = {
        ...input,
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
      }
      exchanges.set(exchange.id, exchange)
      return exchange
    },
    async get(id) {
      return exchanges.get(id)
    },
    async list() {
      return [...exchanges.values()]
    },
  }
}
