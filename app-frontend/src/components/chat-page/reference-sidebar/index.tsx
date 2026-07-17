// chat-page/reference-sidebar/index.tsx
//
// The reference sidebar (chat only): a collapsible panel listing the papers
// actually INGESTED into the corpus. Each row shows the paper's title, its
// arXiv id (mono), a status dot, and a chevron that expands the row to reveal
// the paper's real arXiv abstract.
//
// Papers come from the shared CorpusProvider (GET /api/corpus, issue #65) —
// there is no hardcoded title/id map anymore. GET /api/corpus returns the full
// seed set regardless of ingestion status, so this sidebar filters down to
// `indexed: true` papers itself (issue #86) — otherwise the seed set would
// appear present in the chat before anything has actually been ingested,
// matching the empty state shown on the Sources page. Reading from the shared
// context (issue #97) means an ingest on the Sources page is reflected here
// without a remount. A missing abstract (the agent's graceful-degradation
// shape, e.g. arXiv was unreachable) shows a fallback message instead of an
// empty box.

import { useState } from "react";
import { useNavigate } from "react-router";
import { useCorpusContext } from "@/hooks/corpus-provider";
import type { CorpusPaper } from "@/lib/types";

export default function ReferenceSidebar() {
  const [expanded, setExpanded] = useState(true);
  const { papers, isLoading, error } = useCorpusContext();
  const navigate = useNavigate();

  // Only papers Qdrant actually has indexed should show as "available" — the
  // seed list itself is not evidence anything has been ingested yet, so the
  // chat sidebar mirrors the Sources page and hides not-yet-indexed papers.
  const ingestedPapers = papers.filter((paper) => {
    return paper.indexed === true;
  });

  // Flip the whole panel open/closed. The toggle button stays mounted in both
  // states so a collapsed panel can always be reopened.
  function togglePanel() {
    setExpanded((open) => !open);
  }

  return (
    <>
      {/* Toggle button: floats above the sidebar's left edge, matching the
          design's arrow button. Visible whether the panel is open or not. */}
      <button
        type="button"
        aria-label="Toggle papers"
        aria-expanded={expanded}
        onClick={togglePanel}
        className="absolute left-3.5 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-[9px] border border-border bg-card text-muted-foreground"
      >
        {expanded ? "‹" : "›"}
      </button>

      {expanded && (
        <div className="flex h-full w-62 shrink-0 flex-col overflow-hidden border-r border-border p-3">
          {/* Header label, left-padded to clear the floating toggle button */}
          <div className="flex min-h-11 items-center py-2 pr-1 pl-10.5">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground/80 uppercase">
              Reference · papers
            </span>
          </div>

          <button
            type="button"
            onClick={() => navigate("/sources")}
            className="mb-2 ml-10.5 self-start whitespace-nowrap text-[10px] text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground"
          >
            View sources
          </button>

          {isLoading && (
            <p className="px-2 py-2 text-[12px] text-muted-foreground">
              Loading papers…
            </p>
          )}

          {error && (
            <p className="px-2 py-2 text-[12px] text-destructive">
              Couldn't load papers.
            </p>
          )}

          {!isLoading && !error && ingestedPapers.length === 0 && (
            <p className="px-2 py-2 text-[12px] text-muted-foreground">
              No papers ingested yet.
            </p>
          )}

          {!isLoading && !error && ingestedPapers.length > 0 && (
            <ul className="flex flex-1 flex-col gap-0.5 overflow-auto">
              {ingestedPapers.map((paper) => (
                <PaperRow key={paper.arxiv_id} paper={paper} />
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

// One paper row: title, arXiv id, status dot, and a chevron toggle that
// reveals the real abstract. Split out from the list so its own expand/
// collapse state doesn't need to live on the parent.
function PaperRow({ paper }: { paper: CorpusPaper }) {
  const [abstractOpen, setAbstractOpen] = useState(false);

  function toggleAbstract() {
    setAbstractOpen((open) => !open);
  }

  const dotClasses = paper.indexed ? "bg-green-500" : "bg-muted-foreground/40";

  return (
    <li className="rounded-lg px-2 py-2">
      <div className="flex items-start gap-2">
        {/* Status dot: green = indexed, grey = not indexed. */}
        <span
          data-testid={`status-dot-${paper.arxiv_id}`}
          aria-label={paper.indexed ? "indexed" : "not indexed"}
          className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${dotClasses}`}
        />

        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-medium leading-snug text-foreground/90">
            {paper.title}
          </div>
          <div className="mt-1 font-mono text-[10.5px] text-muted-foreground">
            arXiv:{paper.arxiv_id}
          </div>
        </div>

        {/* Chevron: expands/collapses the abstract below this row. */}
        <button
          type="button"
          aria-label={`Expand abstract for arXiv:${paper.arxiv_id}`}
          aria-expanded={abstractOpen}
          onClick={toggleAbstract}
          className="mt-0.5 shrink-0 text-muted-foreground"
        >
          {abstractOpen ? "⌄" : "›"}
        </button>
      </div>

      {abstractOpen && (
        <p className="mt-1.5 pl-3.5 text-[11px] leading-relaxed text-muted-foreground">
          {paper.abstract || "Abstract unavailable."}
        </p>
      )}
    </li>
  );
}
