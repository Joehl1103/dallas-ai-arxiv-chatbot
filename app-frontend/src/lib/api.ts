import type {
  AskRequest,
  AskResponse,
  IngestRequest,
  IngestResponse,
} from "./types";

// Backend base URL. Points at the Express dev server, which serves
// POST /api/chat on port 3001. Override with VITE_API_URL for other envs.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:3001";

// Turn a non-OK backend response into an Error carrying a user-facing message.
// The backend sends `{ error, hint }` (see ErrorResponse) — e.g. when Ollama is
// down it's "Cannot reach the Ollama service. …". Surface that verbatim so the
// UI can show it instead of a generic "something went wrong". Falls back to the
// status code if the body is missing or not the expected shape.
async function errorFromResponse(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as { error?: unknown; hint?: unknown };
    if (typeof body.error === "string" && body.error.trim() !== "") {
      const hint = typeof body.hint === "string" ? ` ${body.hint}` : "";
      return new Error(`${body.error}${hint}`);
    }
  } catch {
    // Non-JSON or empty body — fall back to the status line below.
  }
  return new Error(`Backend responded with status ${response.status}`);
}

// Sends one chat turn to the backend and returns the parsed response body.
// The backend returns a single buffered JSON object (not a stream), so we read
// and parse it here. Throws on a non-OK response; network errors propagate to
// the caller.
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
    throw await errorFromResponse(response);
  }

  const data: AskResponse = await response.json();
  return data;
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
    throw await errorFromResponse(response);
  }

  const data: IngestResponse = await response.json();
  return data;
}
