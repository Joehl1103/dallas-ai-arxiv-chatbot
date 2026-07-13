// chat-page/reference-sidebar/index.tsx
//
// The reference sidebar (chat only): a collapsible panel listing the
// papers in the corpus, per the design. The design's mockup shows a status
// dot, tag, title, and an expandable description per row — but the
// frontend has no backend route returning per-paper titles, descriptions,
// or ingest status (there's only the flat arXiv-id list used to seed
// ingestion; see lib/arxiv-ids.ts and CLAUDE.md's contract notes). Rather
// than fabricate that data, this renders the one real thing available: the
// corpus's arXiv ids. Wiring titles/descriptions/status is future work that
// needs a new backend route (e.g. surfacing agent-service's summary_store).

import { useState } from "react";
import { HARDCODED_ARXIV_IDS } from "@/lib/arxiv-ids";

export default function ReferenceSidebar() {
  const [expanded, setExpanded] = useState(true);

  return (
    <>
      {/* Toggle button: floats above the sidebar's left edge, matches the
          design's arrow button. Stays visible whether the panel is open or
          collapsed so it can always be reopened. */}
      <button
        type="button"
        aria-label="Toggle papers"
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
        className="absolute left-3.5 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-[9px] border border-border bg-card text-muted-foreground"
      >
        {expanded ? "‹" : "›"}
      </button>

      {expanded && (
        <div className="flex h-full w-62 shrink-0 flex-col overflow-hidden p-3">
          {/* Header label, left-padded to clear the floating toggle button */}
          <div className="flex min-h-11 items-center py-2 pr-1 pl-10.5">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground/80 uppercase">
              Reference · papers
            </span>
          </div>

          <ul className="flex flex-1 flex-col gap-0.5 overflow-auto">
            {HARDCODED_ARXIV_IDS.map((id) => (
              <li
                key={id}
                className="rounded-lg px-2 py-1.5 text-[11.5px] text-muted-foreground"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {id}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
