// Shared SSE helpers for POST /api/chat/stream (Issue #22 Slice 5).

export type StreamStatusEvent = { type: "status"; phase: string };
export type StreamTokenEvent = { type: "token"; text: string };
export type StreamDoneEvent = {
  type: "done";
  answer: string;
  sources: unknown[];
};
export type StreamMetaEvent = {
  type: "meta";
  trace_id: string;
  sources: unknown[];
  usage?: unknown;
};
export type StreamErrorEvent = { type: "error"; message: string };

export type StreamEvent =
  | StreamStatusEvent
  | StreamTokenEvent
  | StreamDoneEvent
  | StreamMetaEvent
  | StreamErrorEvent
  | { type: string; [key: string]: unknown };

/**
 * Pull complete SSE `data:` JSON events out of a growing text buffer.
 * Returns parsed events and the leftover incomplete tail.
 */
export function consumeSseBuffer(buffer: string): {
  events: StreamEvent[];
  rest: string;
} {
  const events: StreamEvent[] = [];
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";

  for (const block of parts) {
    const trimmed = block.trim();
    if (!trimmed.startsWith("data:")) continue;
    const raw = trimmed.slice("data:".length).trim();
    if (!raw) continue;
    try {
      events.push(JSON.parse(raw) as StreamEvent);
    } catch {
      // Skip malformed JSON chunks.
    }
  }

  return { events, rest };
}
