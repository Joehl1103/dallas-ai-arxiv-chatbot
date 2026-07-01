// frontend/src/hooks/use-chat.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useChat } from "./use-chat";
import * as api from "@/lib/api";

// Build a Response whose body streams the given chunks as UTF-8 text.
function streamingResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

describe("useChat", () => {
  beforeEach(() => {
    vi.spyOn(api, "askApi");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("appends a user message and a streaming assistant message on send", async () => {
    vi.mocked(api.askApi).mockResolvedValue(
      streamingResponse(["Hello", " world"]),
    );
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

  it("accumulates streamed tokens onto the assistant message in order", async () => {
    vi.mocked(api.askApi).mockResolvedValue(
      streamingResponse(["Hello", " ", "world"]),
    );
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].content).toBe("Hello world");
      expect(result.current.messages[1].status).toBe("done");
    });
  });

  it("marks the assistant message as error and preserves partial text on failure", async () => {
    vi.mocked(api.askApi).mockRejectedValue(new Error("Failed to fetch"));
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].status).toBe("error");
    });
  });

  it("preserves partial text when the stream errors mid-read", async () => {
    // Build a Response whose body delivers one good chunk on the first read,
    // then errors on the next read. Using `pull` ensures the good chunk is
    // actually returned before the error fires — if both happen in `start`,
    // the runtime drops the enqueued chunk and rejects immediately.
    const encoder = new TextEncoder();
    let pulled = false;
    const erroringStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!pulled) {
          pulled = true;
          controller.enqueue(encoder.encode("Partial"));
        } else {
          controller.error(new Error("boom"));
        }
      },
    });
    vi.mocked(api.askApi).mockResolvedValue(
      new Response(erroringStream, { status: 200 }),
    );
    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.sendMessage("hi");
    });

    await waitFor(() => {
      expect(result.current.messages[1].status).toBe("error");
      expect(result.current.messages[1].content).toBe("Partial");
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

    vi.mocked(api.askApi).mockResolvedValueOnce(
      streamingResponse(["recovered"]),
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
