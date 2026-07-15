import { describe, test, expect } from "vitest"
import { findLastDoneEvent, formatSse } from "./sse"

describe("sse helpers", () => {
  test("findLastDoneEvent returns the last done payload", () => {
    const text = [
      formatSse({ type: "status", phase: "retrieving" }),
      formatSse({ type: "token", text: "Hi" }),
      formatSse({ type: "done", answer: "Hi", sources: [] }),
      formatSse({ type: "done", answer: "Hi there", sources: [{ n: 1 }] }),
    ].join("")

    expect(findLastDoneEvent(text)).toEqual({
      type: "done",
      answer: "Hi there",
      sources: [{ n: 1 }],
    })
  })

  test("findLastDoneEvent returns null when no done event exists", () => {
    expect(findLastDoneEvent(formatSse({ type: "token", text: "x" }))).toBeNull()
  })
})
