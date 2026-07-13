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
export interface AgentIngestResult {
  requested: string[]
  indexed: string[]
  skipped_already_indexed: string[]
  papers_loaded: number
  total_sections: number
  total_chunks: number
  vector_size: number
}

// Thrown for any failed agent call. `status` is the agent's HTTP status for
// non-2xx responses, and undefined for network errors / timeouts — callers
// use that distinction to pick an error message.
export class AgentServiceError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = "AgentServiceError"
    this.status = status
  }
}

export interface AgentClient {
  // `signal` (#50, stop button): an optional external AbortSignal, composed
  // with the client's own per-call timeout. The backend threads in a signal
  // tied to `request.on('close')` so a client disconnect aborts the fetch to
  // the agent instead of letting it run to completion unattended.
  ask(
    request: { query: string; k?: number; arxiv_id?: string },
    signal?: AbortSignal,
  ): Promise<AgentAskResult>
  ingest(request: { arxiv_ids?: string[]; force?: boolean }): Promise<AgentIngestResult>
}

export interface AgentClientOptions {
  baseUrl: string
  askTimeoutMs?: number
  ingestTimeoutMs?: number
}

// Generous defaults: /ask runs a local Ollama generation, /ingest downloads
// and embeds whole papers — both are minutes-scale on first run.
const DEFAULT_ASK_TIMEOUT_MS = 120_000
const DEFAULT_INGEST_TIMEOUT_MS = 600_000

export function createAgentClient(options: AgentClientOptions): AgentClient {
  const baseUrl = options.baseUrl.replace(/\/$/, "")
  const askTimeoutMs = options.askTimeoutMs ?? DEFAULT_ASK_TIMEOUT_MS
  const ingestTimeoutMs = options.ingestTimeoutMs ?? DEFAULT_INGEST_TIMEOUT_MS

  // POST `body` to the agent at `path`, mapping every failure mode to
  // AgentServiceError so callers have a single catch target.
  //
  // `externalSignal` (#50) lets a caller (handleChat, on client disconnect)
  // abort this fetch from the outside. AbortSignal.any([...]) composes it
  // with the per-call timeout so *either* one aborts the request — whichever
  // fires first wins, same as if only one had been passed.
  async function post<T>(
    path: string,
    body: unknown,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<T> {
    const timeoutSignal = AbortSignal.timeout(timeoutMs)
    const signal = externalSignal
      ? AbortSignal.any([timeoutSignal, externalSignal])
      : timeoutSignal

    let response: Response
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: signal,
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new AgentServiceError(
        `agent service unreachable at ${baseUrl}${path}: ${reason}`,
      )
    }

    if (!response.ok) {
      // FastAPI errors carry a JSON `detail` field; fall back to statusText.
      let detail = response.statusText
      try {
        const errorBody = (await response.json()) as { detail?: unknown }
        if (errorBody.detail) {
          detail = typeof errorBody.detail === "string"
            ? errorBody.detail
            : JSON.stringify(errorBody.detail)
        }
      } catch {
        // Non-JSON error body — statusText is the best we have.
      }
      throw new AgentServiceError(
        `agent service responded ${response.status} on ${path}: ${detail}`,
        response.status,
      )
    }

    return (await response.json()) as T
  }

  return {
    ask(request, signal) {
      return post<AgentAskResult>("/ask", request, askTimeoutMs, signal)
    },
    ingest(request) {
      return post<AgentIngestResult>("/ingest", request, ingestTimeoutMs)
    },
  }
}
