// chat-page/reference-sidebar/index.tsx
//
// The reference sidebar (chat only): a collapsible panel listing the papers
// in the corpus, per the design. Each row shows the paper's title and its
// arXiv id (mono), matching the design's row layout.
//
// INTERIM: titles come from the hardcoded CORPUS_PAPERS fixture (see
// lib/arxiv-ids.ts) because no backend route returns real paper metadata yet.
// The design's status dot and expandable abstract are intentionally deferred:
// both need real data (indexed status + the paper abstract), which arrives
// with dynamic arXiv fetching in issue #65. Until then this shows only what
// we can honestly render — the real title and id.

import { useState } from "react";
import { CORPUS_PAPERS } from "@/lib/arxiv-ids";

export default function ReferenceSidebar() {
  const [expanded, setExpanded] = useState(true);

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

          {/* Paper rows: title on top, arXiv id (mono) beneath. */}
          <ul className="flex flex-1 flex-col gap-0.5 overflow-auto">
            {CORPUS_PAPERS.map((paper) => (
              <li
                key={paper.arxivId}
                className="rounded-lg px-2 py-2"
              >
                <div className="text-[12.5px] font-medium leading-snug text-foreground/90">
                  {paper.title}
                </div>
                <div
                  className="mt-1 text-[10.5px] text-muted-foreground"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  arXiv:{paper.arxivId}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
