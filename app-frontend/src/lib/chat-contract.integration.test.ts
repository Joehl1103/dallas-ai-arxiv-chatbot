// Frontend integration test for the chat contract.
//
// Unlike the unit tests, this drives the REAL askApi through the REAL useChat
// hook with nothing mocked except `fetch` at the network boundary. It proves
// the whole frontend chain (fetch -> askApi JSON parse -> useChat state) agrees
// with the backend's response shape.
//
// The fixture below mirrors `backend/src/mock.ts` (MOCK_RESPONSE). The two
// packages are built independently, so the shape is duplicated here rather than
// imported across the package boundary. The repo-level integration test
// (test/integration/chat-contract.test.ts) runs the real backend and is what
// catches drift between these two definitions.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useChat } from "@/hooks/use-chat";
import type { AskResponse } from "@/lib/types";

// Mirrors backend/src/mock.ts MOCK_RESPONSE.
const BACKEND_MOCK_RESPONSE: AskResponse = {
  answer: "DPR replaces sparse retrieval with dense embeddings... [1]",
  sources: [{ n: 1, title: "DPR", section: "Method", text: "..." }],
  usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
  trace_id: "mock-000",
};

// Build a fetch Response whose JSON body is the backend mock.
function backendResponse(): Response {
  return new Response(JSON.stringify(BACKEND_MOCK_RESPONSE), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("chat contract (frontend integration)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends to /api/chat and renders the backend answer + sources end-to-end", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(backendResponse());

    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("How does DPR compare?");
    });

    // The hook hit the agreed endpoint with a well-formed request body.
    expect(fetchMock).toHaveBeenCalledOnce();
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    const calledInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect(calledUrl).toContain("/api/chat");
    expect(calledInit.method).toBe("POST");
    const sentBody = JSON.parse(calledInit.body as string);
    expect(sentBody.query).toBe("How does DPR compare?");
    expect(sentBody.user_id).toBe("anon");

    // The assistant turn carries the parsed answer + sources from the backend.
    await waitFor(() => {
      const assistant = result.current.messages[1];
      expect(assistant.role).toBe("assistant");
      expect(assistant.content).toBe(BACKEND_MOCK_RESPONSE.answer);
      expect(assistant.status).toBe("done");
      expect(assistant.sources).toEqual(BACKEND_MOCK_RESPONSE.sources);
    });
  });
});
