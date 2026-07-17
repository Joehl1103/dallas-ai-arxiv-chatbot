// frontend/src/hooks/use-corpus.ts
//
// Loads the corpus (GET /api/corpus) once on mount and exposes it as
// loading/error/data state, following the same shape as useChat: the hook
// owns state + the fetch call, components just render what it hands back.
//
// Both the reference sidebar (chat page) and the ingest page render from
// this hook — neither holds its own copy of the paper list or a bare id
// array; every paper the frontend knows about comes from here.

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchCorpus } from "@/lib/api";
import type { CorpusPaper } from "@/lib/types";

export function useCorpus() {
  const [papers, setPapers] = useState<CorpusPaper[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Monotonic id for each load() call. Every fetch captures the id it was
  // started with; when it settles, it only writes state if it is STILL the
  // latest load. This guards against overlapping requests (StrictMode's
  // double-mount, or fast navigation away and back) where an earlier, slower
  // fetch could otherwise resolve LAST and clobber a newer request's result —
  // the race behind the "corpus loads once then goes empty" bug.
  const latestRequestId = useRef(0);

  // Run one fetch, updating loading/error/papers state from its outcome.
  // Wrapped in useCallback so it has a stable identity for the effect below
  // and so callers (a manual "retry" button) can call it directly.
  const load = useCallback(async (signal?: AbortSignal) => {
    latestRequestId.current = latestRequestId.current + 1;
    const requestId = latestRequestId.current;

    // True only while this call is still the most recent one. A stale call
    // (a newer load() has since started) must not touch state.
    function isLatest() {
      return requestId === latestRequestId.current;
    }

    setIsLoading(true);
    setError(null);
    try {
      const response = await fetchCorpus(signal);
      if (!isLatest()) {
        return;
      }
      setPapers(response.papers);
      setIsLoading(false);
    } catch (caught) {
      if (!isLatest()) {
        return;
      }
      if (caught instanceof DOMException && caught.name === "AbortError") {
        // The unmount cleanup below aborts on purpose; still clear loading
        // so a later call on the same hook instance never gets stuck.
        setIsLoading(false);
        return;
      }
      const asError =
        caught instanceof Error ? caught : new Error(String(caught));
      setError(asError);
      setIsLoading(false);
    }
  }, []);

  // Load once when the hook first mounts. Abort the in-flight request if
  // the component unmounts before it completes, so we never call setState
  // on an unmounted component.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // The chat gate's single source of truth (issue #97): true only once at
  // least one paper is actually indexed in Qdrant. The seed list on its own
  // (all indexed: false) does NOT count as a populated corpus. Every gated
  // surface — the /chat route guard, the locked nav item, the Sources gate
  // banner — reads this one boolean so "is the corpus populated" is never
  // defined twice and can't drift out of sync.
  const hasCorpus = papers.some((paper) => paper.indexed === true);

  return {
    papers: papers,
    isLoading: isLoading,
    error: error,
    hasCorpus: hasCorpus,
    refetch: load,
  };
}
