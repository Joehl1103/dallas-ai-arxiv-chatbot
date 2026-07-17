// frontend/src/hooks/use-chat.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useChat } from "./use-chat";
import * as api from "@/lib/api";
import type { AskResponse } from "@/lib/types";

// Build a well-formed AskResponse with the given answer + optional sources.
// askApi now resolves to a parsed object (not a streamed Response), so the
// tests mock that object directly.
function askResponse(
  answer: string,
  sources: AskResponse["sources"] = [],
): AskResponse {
  return {
    answer: answer,
    sources: sources,
    usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
    trace_id: "test-000",
  };
}

describe("useChat", () => {
  beforeEach(() => {
    vi.spyOn(api, "askApi");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("appends a user message and a pending assistant message on send", async () => {
    vi.mocked(api.askApi).mockResolvedValue(askResponse("Hello world"));
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[0]).toMatchObject({
      role: "user",
      content: "hi",
    });
    expect(result.current.messages[1].role).toBe("assistant");
  });

  it("puts the answer text and sources onto the assistant message", async () => {
    const sources = [{ n: 1, title: "DPR", section: "Method", text: "..." }];
    vi.mocked(api.askApi).mockResolvedValue(
      askResponse("Hello world", sources),
    );
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].content).toBe("Hello world");
      expect(result.current.messages[1].status).toBe("done");
      expect(result.current.messages[1].sources).toEqual(sources);
    });
  });

  it("marks the assistant message as error on failure", async () => {
    vi.mocked(api.askApi).mockRejectedValue(new Error("Failed to fetch"));
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].status).toBe("error");
    });
  });

  it("stores the caught error's message as errorMessage on failure", async () => {
    vi.mocked(api.askApi).mockRejectedValue(
      new Error(
        "No papers are ingested yet. Ingest the corpus on the Sources page before asking questions.",
      ),
    );
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].errorMessage).toBe(
        "No papers are ingested yet. Ingest the corpus on the Sources page before asking questions.",
      );
    });
  });

  it("surfaces the backend's friendly skipped-RAG message verbatim, with no developer internals", async () => {
    // askApi (lib/api.ts) throws an Error whose message is body.error read
    // straight off the backend's JSON response — this mirrors the 502 the
    // backend now sends when the agent's Deep Agent graph finishes without
    // calling the corpus RAG tool (see app-backend/src/server.ts,
    // SKIPPED_RAG_MESSAGE).
    const friendlyMessage =
      "I couldn't ground an answer in the corpus for that question. Try rephrasing it to be more specific about the papers.";
    vi.mocked(api.askApi).mockRejectedValue(new Error(friendlyMessage));
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].status).toBe("error");
      expect(result.current.messages[1].errorMessage).toBe(friendlyMessage);
    });
    // No raw developer-facing text (agent internals, HTTP status wording)
    // should leak into what the chat UI would render.
    const errorMessage = result.current.messages[1].errorMessage ?? "";
    expect(errorMessage).not.toMatch(/AgentSkippedRagError/);
    expect(errorMessage).not.toMatch(/answer_corpus_question/);
    expect(errorMessage).not.toMatch(/agent service responded/);
  });

  it("retryLast re-sends the last user query and replaces the failed reply", async () => {
    vi.mocked(api.askApi).mockRejectedValueOnce(new Error("Failed to fetch"));
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });
    await waitFor(() =>
      expect(result.current.messages[1].status).toBe("error"),
    );

    vi.mocked(api.askApi).mockResolvedValueOnce(askResponse("recovered"));
    await act(async () => {
      await result.current.retryLast();
    });

    await waitFor(() => {
      expect(result.current.messages[1].content).toBe("recovered");
      expect(result.current.messages[1].status).toBe("done");
    });
  });

  it("retryLast clears errorMessage when resetting the failed reply to pending", async () => {
    vi.mocked(api.askApi).mockRejectedValueOnce(new Error("some backend error"));
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });
    await waitFor(() =>
      expect(result.current.messages[1].errorMessage).toBe(
        "some backend error",
      ),
    );

    // Let the retry's askApi call hang so we can inspect the reset state
    // before it resolves.
    vi.mocked(api.askApi).mockReturnValueOnce(new Promise(() => {}));
    act(() => {
      void result.current.retryLast();
    });

    await waitFor(() => {
      expect(result.current.messages[1].status).toBe("pending");
      expect(result.current.messages[1].errorMessage).toBeUndefined();
    });
  });
});
