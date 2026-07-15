// sources-page/index.tsx
//
// Sources page: displays the corpus's current papers (title + id + links to
// arXiv/ar5iv) as a read-only list, loaded live via useCorpus (GET
// /api/corpus, issue #65) rather than a hardcoded fixture. On-demand
// ingestion is not implemented yet — see
// docs/deferred-work/on-demand-ingestion-plan.md for what that would take.

import SourcesHeader from "./sources-header";
import SourceList from "./source-list";
import { useCorpus } from "@/hooks/use-corpus";

/**
 * SourcesPage: header + centered column listing the papers currently
 * available in the corpus.
 */
export default function SourcesPage() {
  const { papers, isLoading, error } = useCorpus();

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <SourcesHeader />

      <div className="flex flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3 p-5">
          {isLoading && (
            <p className="text-xs text-muted-foreground">Loading papers…</p>
          )}

          {error && (
            <p className="text-xs text-destructive">Couldn't load papers.</p>
          )}

          {!isLoading && !error && papers.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No papers in the corpus yet.
            </p>
          )}

          {!isLoading && !error && papers.length > 0 && (
            <SourceList papers={papers} />
          )}
        </div>
      </div>
    </div>
  );
}