import type { AskRequest, AskResponse } from "./types";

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
