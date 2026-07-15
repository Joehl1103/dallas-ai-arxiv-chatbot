import type {
  AskRequest,
  AskResponse,
  CorpusResponse,
  IngestRequest,
  IngestResponse,
  Source,
  Usage,
} from "./types";
import { consumeSseBuffer, type StreamEvent } from "./sse";

// Backend base URL. Points at the Express dev server, which serves
// POST /api/chat on port 3001. Override with VITE_API_URL for other envs.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:3001";

// Sends one chat turn to the backend and returns the parsed response body.
// Kept for callers that still want unary JSON. Chat UI uses askApiStream.
export async function askApi(
  request: AskRequest,
  signal?: AbortSignal,
): Promise<AskResponse> {
  const response = await fetch(`${API_BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`);
  }

  const data: AskResponse = await response.json();
  return data;
}

export type AskStreamHandlers = {
  onEvent?: (event: StreamEvent) => void;
  onStatus?: (phase: string) => void;
  onToken?: (text: string) => void;
  onDone?: (payload: { answer: string; sources: Source[] }) => void;
  onMeta?: (payload: {
    trace_id: string;
    sources: Source[];
    usage: Usage;
  }) => void;
  onErrorEvent?: (message: string) => void;
};

/**
 * POST /api/chat/stream and invoke handlers as SSE events arrive.
 * Issue #22 Slice 5 — this is what makes tokens appear live in the UI.
 */
export async function askApiStream(
  request: AskRequest,
  handlers: AskStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(request),
    signal: signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`);
  }
  if (!response.body) {
    throw new Error("Backend returned an empty stream body");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = consumeSseBuffer(buffer);
    buffer = rest;
    for (const event of events) {
      dispatchStreamEvent(event, handlers);
    }
  }

  // Flush any final complete event left without trailing blank line.
  if (buffer.trim()) {
    const { events } = consumeSseBuffer(buffer + "\n\n");
    for (const event of events) {
      dispatchStreamEvent(event, handlers);
    }
  }
}

function dispatchStreamEvent(
  event: StreamEvent,
  handlers: AskStreamHandlers,
): void {
  handlers.onEvent?.(event);
  switch (event.type) {
    case "status":
      if (typeof event.phase === "string") {
        handlers.onStatus?.(event.phase);
      }
      break;
    case "token":
      if (typeof event.text === "string") {
        handlers.onToken?.(event.text);
      }
      break;
    case "done":
      handlers.onDone?.({
        answer: String(event.answer ?? ""),
        sources: Array.isArray(event.sources)
          ? (event.sources as Source[])
          : [],
      });
      break;
    case "meta":
      handlers.onMeta?.({
        trace_id: String(event.trace_id ?? ""),
        sources: Array.isArray(event.sources)
          ? (event.sources as Source[])
          : [],
        usage: (event.usage as Usage) ?? {
          input_tokens: 0,
          output_tokens: 0,
          cost_usd: 0,
        },
      });
      break;
    case "error":
      handlers.onErrorEvent?.(String(event.message ?? "Stream error"));
      break;
    default:
      break;
  }
}

// Asks the backend to ingest the given arXiv papers into the vector store.
// Ingestion is slow (the backend allows up to 10 minutes), so callers should
// surface a long-running state. Throws on a non-OK response; network errors
// propagate to the caller.
export async function ingestApi(
  request: IngestRequest,
  signal?: AbortSignal,
): Promise<IngestResponse> {
  const response = await fetch(`${API_BASE_URL}/api/ingest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`);
  }

  const data: IngestResponse = await response.json();
  return data;
}

// Fetches the corpus: every paper's real arXiv metadata (title, abstract,
// authors, published) merged with real indexed status. This is the only
// paper-shaped data the frontend ever holds — the reference sidebar and the
// ingest page both read from this instead of a hardcoded id list. Throws on
// a non-OK response; network errors propagate to the caller.
export async function fetchCorpus(
  signal?: AbortSignal,
): Promise<CorpusResponse> {
  const response = await fetch(`${API_BASE_URL}/api/corpus`, {
    method: "GET",
    signal: signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`);
  }

  const data: CorpusResponse = await response.json();
  return data;
}
