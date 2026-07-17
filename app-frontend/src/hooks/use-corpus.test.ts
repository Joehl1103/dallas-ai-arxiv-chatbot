// frontend/src/hooks/use-corpus.test.ts
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useCorpus } from "./use-corpus";
import * as api from "@/lib/api";
import type { CorpusResponse } from "@/lib/types";

// A well-formed corpus response with one indexed and one not-yet-indexed
// paper, so tests can assert on both states.
const sampleCorpus: CorpusResponse = {
  papers: [
    {
      arxiv_id: "2004.04906",
      title: "Dense Passage Retrieval for Open-Domain Question Answering",
      abstract: "Open-domain question answering relies on efficient retrieval.",
      authors: ["Vladimir Karpukhin"],
      published: "2020-04-10T17:59:15Z",
      indexed: true,
    },
    {
      arxiv_id: "2002.08909",
      title: "REALM: Retrieval-Augmented Language Model Pre-Training",
      abstract: "",
      authors: [],
      published: "",
      indexed: false,
    },
  ],
};

describe("useCorpus", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts in a loading state with no papers", () => {
    // A promise that never settles keeps the hook in the loading state so
    // the test can inspect it before the fetch resolves.
    vi.spyOn(api, "fetchCorpus").mockReturnValue(
      new Promise<CorpusResponse>(() => {}),
    );

    const { result } = renderHook(() => useCorpus());

    expect(result.current.isLoading).toBe(true);
    expect(result.current.papers).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it("loads the corpus on mount and exposes the papers", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);

    const { result } = renderHook(() => useCorpus());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.papers).toEqual(sampleCorpus.papers);
    expect(result.current.error).toBeNull();
  });

  it("sets an error and clears loading when fetchCorpus rejects", async () => {
    vi.spyOn(api, "fetchCorpus").mockRejectedValue(
      new Error("Backend responded with status 502"),
    );

    const { result } = renderHook(() => useCorpus());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.papers).toEqual([]);
  });

  it("clears isLoading when a fetch is aborted, instead of leaving it stuck true", async () => {
    // Simulate fetchCorpus rejecting with an AbortError, the same shape the
    // browser's fetch throws when its AbortSignal fires (e.g. a component
    // unmounting mid-request). isLoading must still settle to false so a
    // later call to the same hook instance isn't permanently stuck loading.
    vi.spyOn(api, "fetchCorpus").mockRejectedValue(
      new DOMException("The operation was aborted.", "AbortError"),
    );

    const { result } = renderHook(() => useCorpus());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.papers).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it("ignores a stale in-flight fetch that resolves after a newer one (overlapping loads)", async () => {
    // Reproduces the real dev-browser race behind the reported bug: two loads
    // overlap (StrictMode double-mount, or fast navigation away and back), and
    // the EARLIER request resolves LAST. The hook must reflect the NEWEST
    // request's result, never let a stale earlier response win.
    //
    // load #1 -> resolves to an EMPTY corpus, but slowly (arrives last)
    // load #2 -> resolves to the real papers, quickly (arrives first)
    // Final state must be the real papers, not the stale empty result.
    let resolveFirst: (value: CorpusResponse) => void = () => {};
    const firstResponse = new Promise<CorpusResponse>((resolve) => {
      resolveFirst = resolve;
    });
    const emptyCorpus: CorpusResponse = { papers: [] };

    vi.spyOn(api, "fetchCorpus")
      .mockReturnValueOnce(firstResponse) // load #1: pending, resolves later
      .mockResolvedValueOnce(sampleCorpus); // load #2: resolves right away

    const { result } = renderHook(() => useCorpus());

    // Kick off a second (newer) load while the first is still pending, then let
    // it settle to the real papers.
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.papers).toEqual(sampleCorpus.papers);

    // Now the STALE first request finally resolves (to empty). It must NOT
    // overwrite the newer result.
    await act(async () => {
      resolveFirst(emptyCorpus);
      await firstResponse;
    });

    expect(result.current.papers).toEqual(sampleCorpus.papers);
  });

  describe("hasCorpus (empty-corpus gate signal, issue #97)", () => {
    // hasCorpus is the single source of truth for the chat gate: it is true
    // only once at least one paper is actually indexed in Qdrant. The seed
    // list alone (indexed: false) must NOT count as a populated corpus.

    it("is false before the fetch resolves (no papers known yet)", () => {
      vi.spyOn(api, "fetchCorpus").mockReturnValue(
        new Promise<CorpusResponse>(() => {}),
      );

      const { result } = renderHook(() => useCorpus());

      expect(result.current.hasCorpus).toBe(false);
    });

    it("is false when every paper is unindexed (seed list only)", async () => {
      const unindexedOnly: CorpusResponse = {
        papers: [
          {
            arxiv_id: "2002.08909",
            title: "REALM",
            abstract: "",
            authors: [],
            published: "",
            indexed: false,
          },
        ],
      };
      vi.spyOn(api, "fetchCorpus").mockResolvedValue(unindexedOnly);

      const { result } = renderHook(() => useCorpus());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.hasCorpus).toBe(false);
    });

    it("is true once at least one paper is indexed", async () => {
      vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);

      const { result } = renderHook(() => useCorpus());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      // sampleCorpus has one indexed paper and one unindexed one.
      expect(result.current.hasCorpus).toBe(true);
    });
  });

  it("refetch() re-runs fetchCorpus and can recover from a prior error", async () => {
    vi.spyOn(api, "fetchCorpus")
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(sampleCorpus);

    const { result } = renderHook(() => useCorpus());
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.error).toBeNull();
    expect(result.current.papers).toEqual(sampleCorpus.papers);
  });
});
