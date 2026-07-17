// hooks/corpus-provider.tsx — shared corpus state (issue #97).
//
// useCorpus owns one corpus fetch + its loading/error/hasCorpus state. Before
// this provider, each consumer (AppNav, ChatGate, SourcesPage) called
// useCorpus() separately, so each had its OWN copy and its own fetch — and an
// ingest on one surface never reached the others until they remounted. That
// broke the chat gate: after ingesting on Sources, the nav's Chat item stayed
// locked because AppNav's private corpus state was stale.
//
// CorpusProvider calls useCorpus ONCE and hands the result to the whole tree
// via context, mirroring ThemeProvider/ToastProvider. Every consumer reads the
// same hasCorpus, and refetch() (called after an ingest) updates all of them
// at once. This is the single source of truth for corpus state app-wide.

import { createContext, useContext, type ReactNode } from "react";
import { useCorpus } from "./use-corpus";

// The context value is exactly what useCorpus returns, so consumers that used
// to call useCorpus() can switch to useCorpusContext() with no shape change.
type CorpusContextValue = ReturnType<typeof useCorpus>;

const CorpusContext = createContext<CorpusContextValue | undefined>(undefined);

export function CorpusProvider({ children }: { children: ReactNode }) {
  // One useCorpus instance backs the entire app.
  const corpus = useCorpus();
  return (
    <CorpusContext.Provider value={corpus}>{children}</CorpusContext.Provider>
  );
}

// Reads the shared corpus context. Throws outside a CorpusProvider so a
// missing provider fails loudly rather than silently returning undefined —
// same guard style as useTheme/useToast.
export function useCorpusContext(): CorpusContextValue {
  const context = useContext(CorpusContext);
  if (context === undefined) {
    throw new Error("useCorpusContext must be used within a CorpusProvider");
  }
  return context;
}
