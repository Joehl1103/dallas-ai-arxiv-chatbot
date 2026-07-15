// Frontend integration test for the chat contract (streaming).
//
// Drives real askApiStream through real useChat with fetch mocked at the
// network boundary. Proves the frontend understands the backend SSE shape.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useChat } from "@/hooks/use-chat";

const SOURCES = [{ n: 1, title: "DPR", section: "Method", text: "..." }];

function streamResponse(): Response {
  const sse = [
    { type: "status", phase: "retrieving" },
    { type: "status", phase: "generating" },
    { type: "token", text: "DPR " },
    { type: "token", text: "uses dense embeddings" },
    {
      type: "done",
      answer: "DPR uses dense embeddings",
      sources: SOURCES,
    },
    {
      type: "meta",
      trace_id: "mock-000",
      sources: SOURCES,
      usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
    },
  ]
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");

  return new Response(sse, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("chat contract (frontend streaming integration)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends to /api/chat/stream and accumulates tokens end-to-end", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(streamResponse());

    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("How does DPR compare?");
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain("/api/chat/stream");

    await waitFor(() => {
      const assistant = result.current.messages[1];
      expect(assistant.role).toBe("assistant");
      expect(assistant.content).toBe("DPR uses dense embeddings");
      expect(assistant.status).toBe("done");
      expect(assistant.sources).toEqual(SOURCES);
    });
  });
});
