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
  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetchCorpus();
      setPapers(response.papers);
    } catch (caught) {
      const asError =
        caught instanceof Error ? caught : new Error(String(caught));
      setError(asError);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load once when the hook first mounts.
  useEffect(() => {
    void load();
  }, [load]);

  return {
    papers: papers,
    isLoading: isLoading,
    error: error,
    refetch: load,
  };
}
