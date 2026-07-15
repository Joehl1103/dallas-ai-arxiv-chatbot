// frontend/src/hooks/use-chat.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useChat } from "./use-chat";
import * as api from "@/lib/api";
import type { Source } from "@/lib/types";

describe("useChat", () => {
  beforeEach(() => {
    vi.spyOn(api, "askApiStream");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("appends a user message and a pending assistant message on send", async () => {
    vi.mocked(api.askApiStream).mockImplementation(async (_req, handlers) => {
      handlers.onToken?.("Hello");
      handlers.onDone?.({ answer: "Hello", sources: [] });
      handlers.onMeta?.({
        trace_id: "t1",
        sources: [],
        usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
      });
    });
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

  it("accumulates streamed tokens then marks done with sources", async () => {
    const sources: Source[] = [
      { n: 1, title: "DPR", section: "Method", text: "..." },
    ];
    vi.mocked(api.askApiStream).mockImplementation(async (_req, handlers) => {
      handlers.onStatus?.("retrieving");
      handlers.onStatus?.("generating");
      handlers.onToken?.("Hello ");
      handlers.onToken?.("world");
      handlers.onDone?.({ answer: "Hello world", sources });
      handlers.onMeta?.({
        trace_id: "t1",
        sources,
        usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
      });
    });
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
    vi.mocked(api.askApiStream).mockRejectedValue(new Error("Failed to fetch"));
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].status).toBe("error");
    });
  });

  it("retryLast re-sends the last user query and replaces the failed reply", async () => {
    vi.mocked(api.askApiStream).mockRejectedValueOnce(
      new Error("Failed to fetch"),
    );
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });
    await waitFor(() =>
      expect(result.current.messages[1].status).toBe("error"),
    );

    vi.mocked(api.askApiStream).mockImplementationOnce(
      async (_req, handlers) => {
        handlers.onToken?.("recovered");
        handlers.onDone?.({ answer: "recovered", sources: [] });
        handlers.onMeta?.({
          trace_id: "t2",
          sources: [],
          usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
        });
      },
    );
    await act(async () => {
      await result.current.retryLast();
    });

    await waitFor(() => {
      expect(result.current.messages[1].content).toBe("recovered");
      expect(result.current.messages[1].status).toBe("done");
    });
  });
});
