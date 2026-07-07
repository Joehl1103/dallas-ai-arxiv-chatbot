import type {
  AskRequest,
  AskResponse,
  AuthUser,
  IngestRequest,
  IngestResponse,
  LoginRequest,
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
    throw new Error(`Backend responded with status ${response.status}`);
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
    throw new Error(`Backend responded with status ${response.status}`);
  }

  const data: IngestResponse = await response.json();
  return data;
}

// Logs a user in by username. The backend find-or-creates the matching
// `users` row and returns its identity — first-time and returning users go
// through the identical path (issue #26). Throws on a non-OK response;
// network errors propagate to the caller.
export async function loginApi(
  request: LoginRequest,
  signal?: AbortSignal,
): Promise<AuthUser> {
  const response = await fetch(`${API_BASE_URL}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`);
  }

  const data: AuthUser = await response.json();
  return data;
}
