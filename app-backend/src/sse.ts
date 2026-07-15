// Helpers for Server-Sent Events used by POST /api/chat/stream (Issue #22).

export type SseDonePayload = {
  type: "done"
  answer: string
  sources: unknown[]
}

/**
 * Scan a chunk of SSE text for complete `data: {...}` events and return
 * the last `done` payload if any. Used while proxying so we can persist
 * the exchange after the stream finishes.
 */
export function findLastDoneEvent(sseText: string): SseDonePayload | null {
  let last: SseDonePayload | null = null
  for (const block of sseText.split("\n\n")) {
    const trimmed = block.trim()
    if (!trimmed.startsWith("data:")) continue
    const raw = trimmed.slice("data:".length).trim()
    if (!raw) continue
    try {
      const parsed = JSON.parse(raw) as { type?: string }
      if (parsed.type === "done") {
        last = parsed as SseDonePayload
      }
    } catch {
      // Incomplete or non-JSON — ignore until a full event arrives.
    }
  }
  return last
}

export function formatSse(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`
}
