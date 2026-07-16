// frontend/src/hooks/use-corpus.ts
//
// Loads the corpus (GET /api/corpus) once on mount and exposes it as
// loading/error/data state, following the same shape as useChat: the hook
// owns state + the fetch call, components just render what it hands back.
//
// Both the reference sidebar (chat page) and the ingest page render from
// this hook — neither holds its own copy of the paper list or a bare id
// array; every paper the frontend knows about comes from here.

import { useCallback, useEffect, useState } from "react";
import { fetchCorpus } from "@/lib/api";
import type { CorpusPaper } from "@/lib/types";

export function useCorpus() {
  const [papers, setPapers] = useState<CorpusPaper[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Run one fetch, updating loading/error/papers state from its outcome.
  // Wrapped in useCallback so it has a stable identity for the effect below
  // and so callers (a manual "retry" button) can call it directly.
  const load = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetchCorpus(signal);
      setPapers(response.papers);
      setIsLoading(false);
    } catch (caught) {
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

  return {
    papers: papers,
    isLoading: isLoading,
    error: error,
    refetch: load,
  };
}
