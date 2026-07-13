// frontend/src/hooks/use-chat.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useChat } from "./use-chat";
import * as api from "@/lib/api";
import type { AskRequest, AskResponse } from "@/lib/types";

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

  // A fetch-like mock: resolves only if the given signal never aborts,
  // otherwise rejects with the same AbortError shape the real `fetch` throws
  // when its signal fires. This is what lets `stop()` actually settle
  // sendMessage's promise in these tests, the same way a real aborted fetch
  // settles the browser's request.
  function abortableAskApi(
    onSignal?: (signal: AbortSignal | undefined) => void,
  ) {
    return vi.fn(
      (_request: AskRequest, signal?: AbortSignal) =>
        new Promise<AskResponse>((_resolve, reject) => {
          onSignal?.(signal);
          signal?.addEventListener("abort", () => {
            reject(new DOMException("The user aborted a request.", "AbortError"));
          });
        }),
    );
  }

  // #50: stop() is "undo the send" — abort the in-flight fetch, remove both
  // bubbles it created, restore the typed text to the draft, and clear
  // isSending. Nothing about the stopped exchange is persisted.
  describe("stop (#50 stop button)", () => {
    it("passes an AbortSignal into askApi on every send", async () => {
      vi.mocked(api.askApi).mockResolvedValue(askResponse("hi there"));
      const { result } = renderHook(() => useChat());

      await act(async () => {
        await result.current.sendMessage("hi");
      });

      const [, signal] = vi.mocked(api.askApi).mock.calls[0];
      expect(signal).toBeInstanceOf(AbortSignal);
    });

    it("aborts the in-flight fetch when stop is called", async () => {
      let capturedSignal: AbortSignal | undefined;
      vi.mocked(api.askApi).mockImplementation(
        abortableAskApi((signal) => {
          capturedSignal = signal;
        }),
      );
      const { result } = renderHook(() => useChat());

      let sendPromise: Promise<void>;
      act(() => {
        sendPromise = result.current.sendMessage("what is DPR?");
      });
      await waitFor(() => expect(result.current.isSending).toBe(true));

      await act(async () => {
        result.current.stop();
        await sendPromise;
      });

      expect(capturedSignal?.aborted).toBe(true);
    });

    it("removes both the user bubble and the pending assistant bubble", async () => {
      vi.mocked(api.askApi).mockImplementation(abortableAskApi());
      const { result } = renderHook(() => useChat());

      let sendPromise: Promise<void>;
      act(() => {
        sendPromise = result.current.sendMessage("what is DPR?");
      });
      await waitFor(() => expect(result.current.messages).toHaveLength(2));

      await act(async () => {
        result.current.stop();
        await sendPromise;
      });

      expect(result.current.messages).toHaveLength(0);
    });

    it("restores the original query text into the draft", async () => {
      vi.mocked(api.askApi).mockImplementation(abortableAskApi());
      const { result } = renderHook(() => useChat());

      let sendPromise: Promise<void>;
      act(() => {
        sendPromise = result.current.sendMessage("what is DPR?");
      });
      await waitFor(() => expect(result.current.isSending).toBe(true));

      await act(async () => {
        result.current.stop();
        await sendPromise;
      });

      expect(result.current.draft).toBe("what is DPR?");
    });

    it("clears isSending after stop", async () => {
      vi.mocked(api.askApi).mockImplementation(abortableAskApi());
      const { result } = renderHook(() => useChat());

      let sendPromise: Promise<void>;
      act(() => {
        sendPromise = result.current.sendMessage("what is DPR?");
      });
      await waitFor(() => expect(result.current.isSending).toBe(true));

      await act(async () => {
        result.current.stop();
        await sendPromise;
      });

      expect(result.current.isSending).toBe(false);
    });

    it("is a no-op when nothing is in flight", () => {
      const { result } = renderHook(() => useChat());

      expect(() => {
        act(() => {
          result.current.stop();
        });
      }).not.toThrow();
      expect(result.current.messages).toHaveLength(0);
    });

    // CodeRabbit: stop() unconditionally removed both messages tracked on
    // inFlightRef. During a normal send those messages were just created by
    // this send, so removing them is the correct "undo". But retryLast()
    // points inFlightRef at the *original* (pre-existing) question and
    // reply, not new ones — so stopping a retry must NOT delete history,
    // only put the reply back into an error state.
    it("keeps the original question and reply when stopping a retry (does not delete history)", async () => {
      vi.mocked(api.askApi).mockRejectedValueOnce(new Error("Failed to fetch"));
      const { result } = renderHook(() => useChat());

      await act(async () => {
        await result.current.sendMessage("what is DPR?");
      });
      await waitFor(() =>
        expect(result.current.messages[1].status).toBe("error"),
      );

      vi.mocked(api.askApi).mockImplementation(abortableAskApi());
      let retryPromise: Promise<void>;
      act(() => {
        retryPromise = result.current.retryLast();
      });
      await waitFor(() => expect(result.current.isSending).toBe(true));

      await act(async () => {
        result.current.stop();
        await retryPromise;
      });

      expect(result.current.messages).toHaveLength(2);
      expect(result.current.messages[0]).toMatchObject({
        role: "user",
        content: "what is DPR?",
      });
      expect(result.current.messages[1].status).toBe("error");
    });
  });
});
