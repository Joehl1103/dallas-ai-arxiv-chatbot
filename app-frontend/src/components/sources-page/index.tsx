// sources-page/index.tsx
//
// Sources page: displays the corpus's current hardcoded arXiv papers
// (title + id + links to arXiv/ar5iv) as a read-only list. On-demand
// ingestion is not implemented yet — see
// docs/deferred-work/on-demand-ingestion-plan.md for what that would take.

import SourcesHeader from "./sources-header";
import SourceList from "./source-list";
import { CORPUS_PAPERS } from "@/lib/arxiv-ids";

// Re-export for any existing imports (e.g. tests) that reference the corpus.
export { CORPUS_PAPERS } from "@/lib/arxiv-ids";

/**
 * SourcesPage: header + centered column listing the papers currently
 * available in the corpus.
 */
export default function SourcesPage() {
  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <SourcesHeader />

      <div className="flex flex-1 flex-col overflow-y-auto">
        <div
          className="mx-auto flex w-full flex-col gap-3"
          style={{ maxWidth: "640px", padding: "20px" }}
        >
          <SourceList papers={CORPUS_PAPERS} />
        </div>
      </div>
    </div>
  );
}