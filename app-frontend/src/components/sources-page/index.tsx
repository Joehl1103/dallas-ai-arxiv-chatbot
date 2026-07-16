// sources-page/index.tsx
//
// Sources page: displays the corpus's INGESTED papers (title + id + links to
// arXiv/ar5iv) as a read-only list, loaded live via useCorpus (GET
// /api/corpus, issue #65) rather than a hardcoded fixture. GET /api/corpus
// returns the full seed set regardless of ingestion status, so this page
// filters down to `indexed: true` papers itself — otherwise the hardcoded
// seed set would appear present before anything has actually been ingested
// (issue #86). The "Ingest corpus" button lets a user trigger ingestion
// directly from this page.

import SourcesHeader from "./sources-header";
import SourceList from "./source-list";
import IngestButton from "./ingest-button";
import { useCorpus } from "@/hooks/use-corpus";

/**
 * SourcesPage: header + centered column listing the papers currently
 * ingested into the corpus, plus a button to trigger ingestion.
 */
export default function SourcesPage() {
  const { papers, isLoading, error, refetch } = useCorpus();

  // Only papers Qdrant actually has indexed should show as "available" —
  // the seed list itself is not evidence anything has been ingested yet.
  const ingestedPapers = papers.filter((paper) => {
    return paper.indexed === true;
  });

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <SourcesHeader />

      <div className="flex flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3 p-5">
          <IngestButton onIngested={refetch} />

          {isLoading && (
            <p className="text-xs text-muted-foreground">Loading papers…</p>
          )}

          {error && (
            <p className="text-xs text-destructive">Couldn't load papers.</p>
          )}

          {!isLoading && !error && ingestedPapers.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No papers ingested yet.
            </p>
          )}

          {!isLoading && !error && ingestedPapers.length > 0 && (
            <SourceList papers={ingestedPapers} />
          )}
        </div>
      </div>
    </div>
  );
}