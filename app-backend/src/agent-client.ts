// HTTP client for the agent service (FastAPI, agent-service/app/main.py).
// One place that knows the agent's URL, request/response shapes, and failure
// modes, so route handlers only deal with typed results or AgentServiceError.

// One retrieved citation as the agent service returns it — richer than the
// `Source` shape the chat endpoint exposes. Kept in full on the Exchange so
// nothing is lost for future persistence.
export interface AgentSourceCitation {
  n: number
  chunk_id: string
  score: number
  title: string
  arxiv_id: string
  section: string
  chunk_index: number
  text: string
}

// The agent's POST /ask response body.
export interface AgentAskResult {
  answer: string
  sources: AgentSourceCitation[]
}

// The agent's POST /ingest response body.
// Since dual A+B ingest, top-level fields stay Method-A-compatible; nested
// method_a / method_b carry per-strategy details when present.
export interface AgentIngestResult {
  requested: string[]
  indexed: string[]
  skipped_already_indexed: string[]
  papers_loaded: number
  total_sections: number
  total_chunks: number
  vector_size: number
  strategy?: string
  method_a?: Record<string, unknown>
  method_b?: Record<string, unknown>
}

// One row of the agent's GET /corpus response — arXiv metadata merged with
// real indexed status. `authors` is a list because a paper can have several.
export interface AgentCorpusPaper {
  arxiv_id: string
  title: string
  abstract: string
  authors: string[]
  published: string
  indexed: boolean
}

// The agent's GET /corpus response body.
export interface AgentCorpusResult {
  papers: AgentCorpusPaper[]
}

// Thrown for any failed agent call. `status` is the agent's HTTP status for
// non-2xx responses, and undefined for network errors / timeouts — callers
// use that distinction to pick an error message. `detail` is the agent's raw
// JSON `detail` string (undefined when the error body wasn't parseable JSON),
// kept separate from the composed `message` so callers can pattern-match on
// the agent's exact wording (e.g. the "skipped RAG" 502) without depending on
// the format of the composed message.
export class AgentServiceError extends Error {
  readonly status?: number
  readonly detail?: string

  constructor(message: string, status?: number, detail?: string) {
    super(message)
    this.name = "AgentServiceError"
    this.status = status
    this.detail = detail
  }
}

export interface AgentClient {
  ask(request: { query: string; k?: number; arxiv_id?: string }): Promise<AgentAskResult>
  ingest(request: { arxiv_ids?: string[]; force?: boolean }): Promise<AgentIngestResult>
  corpus(): Promise<AgentCorpusResult>
}

export interface AgentClientOptions {
  baseUrl: string
  askTimeoutMs?: number
  ingestTimeoutMs?: number
  corpusTimeoutMs?: number
}

// Generous defaults: /ask runs a local Ollama generation, /ingest downloads
// and embeds whole papers — both are minutes-scale on first run. /corpus is
// a handful of small arXiv Atom fetches plus a Qdrant scroll, so it gets a
// much shorter timeout, similar to /ask.
const DEFAULT_ASK_TIMEOUT_MS = 120_000
const DEFAULT_INGEST_TIMEOUT_MS = 600_000
const DEFAULT_CORPUS_TIMEOUT_MS = 30_000

export function createAgentClient(options: AgentClientOptions): AgentClient {
  const baseUrl = options.baseUrl.replace(/\/$/, "")
  const askTimeoutMs = options.askTimeoutMs ?? DEFAULT_ASK_TIMEOUT_MS
  const ingestTimeoutMs = options.ingestTimeoutMs ?? DEFAULT_INGEST_TIMEOUT_MS
  const corpusTimeoutMs = options.corpusTimeoutMs ?? DEFAULT_CORPUS_TIMEOUT_MS

  // Send one request to the agent at `path`, mapping every failure mode to
  // AgentServiceError so callers have a single catch target. Shared by
  // post() and get() below — only the HTTP method and body differ.
  async function send<T>(
    path: string,
    init: { method: "GET" | "POST"; body?: unknown },
    timeoutMs: number,
  ): Promise<T> {
    let response: Response
    try {
      const headers: Record<string, string> = { Accept: "application/json" }
      if (init.body !== undefined) {
        headers["Content-Type"] = "application/json"
      }
      const requestInit: RequestInit = {
        method: init.method,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      }
      if (init.body !== undefined) {
        requestInit.body = JSON.stringify(init.body)
      }
      response = await fetch(`${baseUrl}${path}`, requestInit)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new AgentServiceError(
        `agent service unreachable at ${baseUrl}${path}: ${reason}`,
      )
    }

    if (!response.ok) {
      // FastAPI errors carry a JSON `detail` field; fall back to statusText
      // for the composed `message`. `rawDetail` stays undefined unless the
      // body was parseable JSON with a `detail` field — callers that need to
      // pattern-match on the agent's exact wording (e.g. isSkippedRagError in
      // server.ts) use `rawDetail`, not the statusText-augmented `detail`.
      let detail = response.statusText
      let rawDetail: string | undefined
      try {
        const errorBody = (await response.json()) as { detail?: unknown }
        if (errorBody.detail) {
          detail = typeof errorBody.detail === "string"
            ? errorBody.detail
            : JSON.stringify(errorBody.detail)
          rawDetail = detail
        }
      } catch {
        // Non-JSON error body — statusText is the best we have.
      }
      throw new AgentServiceError(
        `agent service responded ${response.status} on ${path}: ${detail}`,
        response.status,
        rawDetail,
      )
    }

    return (await response.json()) as T
  }

  // POST `body` to the agent at `path`.
  function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
    return send<T>(path, { method: "POST", body }, timeoutMs)
  }

  // GET the agent at `path` — no body to send.
  function get<T>(path: string, timeoutMs: number): Promise<T> {
    return send<T>(path, { method: "GET" }, timeoutMs)
  }

  return {
    ask(request) {
      return post<AgentAskResult>("/ask", request, askTimeoutMs)
    },
    ingest(request) {
      return post<AgentIngestResult>("/ingest", request, ingestTimeoutMs)
    },
    corpus() {
      return get<AgentCorpusResult>("/corpus", corpusTimeoutMs)
    },
  }
}
