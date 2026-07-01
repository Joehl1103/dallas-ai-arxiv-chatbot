import type { AskRequest } from "./types";

// Backend base URL. The /ask endpoint does not exist yet; set VITE_API_URL
// to point at the real backend once it does.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:8000";

// Sends one chat turn to the backend. Throws on a non-OK response; network
// errors propagate to the caller. Returns the raw Response so the caller can
// read the streamed body.
export async function askApi(
  request: AskRequest,
  signal?: AbortSignal,
): Promise<Response> {
  const response = await fetch(`${API_BASE_URL}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`);
  }

  return response;
}
