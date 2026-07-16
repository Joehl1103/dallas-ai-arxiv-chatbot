// chat-page/chat-turn/assistant-bubble/sources/source-item.tsx
//
// A single row in the collapsible Sources section (issue #73): the citation
// number, the paper title, and the section beneath it. Clicking the row opens
// that source in the page-level docked panel via the `onOpen` callback — the
// row itself holds no dialog/panel state.

import type { Source } from "@/lib/types";

export default function SourceItem({
  source,
  onOpen,
}: {
  source: Source;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-accent/60"
      >
        {/* Citation number, matching the [n] markers in the answer text. */}
        <span
          aria-hidden="true"
          className="w-[15px] shrink-0 pt-px text-[11px] font-medium tabular-nums text-muted-foreground/70"
        >
          {source.n}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[12.5px] font-medium leading-[1.35] text-foreground/90">
            {source.title}
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
            {source.section}
          </span>
        </span>
      </button>
    </li>
  );
}
