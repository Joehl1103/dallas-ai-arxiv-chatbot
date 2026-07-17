import type {
  AskRequest,
  AskResponse,
  CorpusResponse,
  IngestRequest,
  IngestResponse,
} from "./types";

// Backend base URL. Points at the Express dev server, which serves
// POST /api/chat on port 3001. Override with VITE_API_URL for other envs.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:3001";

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
    const errorMessage = await readErrorMessage(response);
    throw new Error(errorMessage);
  }

  const data: AskResponse = await response.json();
  return data;
}

// Reads a specific error message out of a non-OK response body, e.g. the
// backend's 409 "No papers are ingested yet..." body. Falls back to a
// generic status message if the body isn't JSON or has no `error` field, so
// callers always get a usable Error either way.
async function readErrorMessage(response: Response): Promise<string> {
  const fallback = `Backend responded with status ${response.status}`;
  try {
    const body: { error?: string } | null = await response.json();
    if (body && body.error) {
      return body.error;
    }
    return fallback;
  } catch {
    return fallback;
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
    const errorMessage = await readErrorMessage(response);
    throw new Error(errorMessage);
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
    const errorMessage = await readErrorMessage(response);
    throw new Error(errorMessage);
  }

  const data: CorpusResponse = await response.json();
  return data;
}
