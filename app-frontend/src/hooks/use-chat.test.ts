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

  it("marks the assistant message as error and keeps the failure message", async () => {
    vi.mocked(api.askApi).mockRejectedValue(
      new Error("Cannot reach the Ollama service. Make sure Ollama is running."),
    );
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].status).toBe("error");
      // The backend's actionable message is preserved for the UI to render.
      expect(result.current.messages[1].error).toBe(
        "Cannot reach the Ollama service. Make sure Ollama is running.",
      );
    });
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
});
