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

import { useEffect, useRef } from "react";
import SourcesHeader from "./sources-header";
import SourceList from "./source-list";
import IngestButton from "./ingest-button";
import GateBanner from "./gate-banner";
import { useCorpusContext } from "@/hooks/corpus-provider";
import { useToast } from "@/toast";

/**
 * SourcesPage: header + centered column listing the papers currently
 * ingested into the corpus, plus a button to trigger ingestion.
 */
export default function SourcesPage() {
  const { papers, isLoading, error, hasCorpus, refetch } = useCorpusContext();
  const { show } = useToast();

  // Fire the "chat unlocked" toast on the first successful ingest, i.e. the
  // moment the corpus goes from empty to populated (issue #97).
  //
  // Two refs cooperate so the toast fires exactly once, only on a real
  // empty→non-empty transition:
  //
  //   - armedRef is set true only when an ingest is kicked off from an empty
  //     corpus. This is what prevents the toast from firing on a normal page
  //     load of an already-populated corpus — nothing armed it.
  //   - the effect watches hasCorpus and, once it is armed and hasCorpus has
  //     become true, fires the toast and disarms. Watching hasCorpus (rather
  //     than firing inline after refetch) means we read the real post-refetch
  //     value from React state instead of a stale closure.
  const unlockArmedRef = useRef(false);

  // Called by IngestButton the instant ingestion starts. If chat is still
  // locked at that point, arm the unlock toast for when the refetch lands.
  function handleIngestStart() {
    if (!hasCorpus) {
      unlockArmedRef.current = true;
    }
  }

  useEffect(() => {
    if (unlockArmedRef.current && hasCorpus) {
      // The armed ingest just turned an empty corpus non-empty.
      unlockArmedRef.current = false;
      show("Corpus ready · chat unlocked");
    }
  }, [hasCorpus, show]);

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
          {/* Chat-lock gate banner: shown only once loading has resolved to an
              actually-empty corpus. hasCorpus is also false during the initial
              load, so gating on !isLoading too avoids flashing the locked
              banner on a corpus that turns out to be populated. */}
          {!isLoading && !hasCorpus && <GateBanner />}

          <IngestButton
            onIngestStart={handleIngestStart}
            onIngested={refetch}
          />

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
