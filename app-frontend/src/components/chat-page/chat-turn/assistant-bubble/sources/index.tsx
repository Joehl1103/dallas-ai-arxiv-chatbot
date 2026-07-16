// chat-page/chat-turn/assistant-bubble/sources/index.tsx
//
// The collapsible "Sources" section shown beneath an assistant answer
// (issue #73). A "SOURCES · n" header with a Hide/Show toggle + chevron; when
// expanded it lists each source's title + section as clickable rows that open
// the docked source panel. Renders nothing when there are no sources, so it is
// safe to always include in the bubble.
//
// Per-message state, COLLAPSED by default (honoring #67, which overrides the
// mockup's default-open state).

import { useState } from "react";
import SourceItem from "./source-item";
import type { Source } from "@/lib/types";

export default function Sources({
  sources,
  onOpenSource,
}: {
  sources?: Source[];
  onOpenSource: (source: Source) => void;
}) {
  // Whether the source list is expanded. Starts closed.
  const [open, setOpen] = useState(false);

  if (!sources || sources.length === 0) {
    return null;
  }

  // Flip the section open/closed.
  function toggleOpen() {
    setOpen((wasOpen) => !wasOpen);
  }

  const toggleLabel = open ? "Hide" : "Show";

  return (
    <div className="mt-3.5 border-t border-border pt-2.5">
      {/* Header row: SOURCES label + count + Hide/Show + chevron. The whole
          row is the toggle button. */}
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        className="-mx-1.5 -my-1 flex w-[calc(100%+0.75rem)] items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-accent/60"
      >
        <span className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
          Sources
        </span>
        <span className="text-[11px] text-muted-foreground/60">
          {sources.length}
        </span>
        <span className="ml-auto text-[11px] text-muted-foreground">
          {toggleLabel}
        </span>
        {/* Chevron: points down when open, left (−90°) when collapsed. */}
        <span
          aria-hidden="true"
          className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-md bg-accent text-[10px] leading-none text-muted-foreground transition-transform duration-200"
          style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)" }}
        >
          ▾
        </span>
      </button>

      {/* Source rows, only mounted when expanded. */}
      {open && (
        <ul className="mt-2 flex flex-col gap-px">
          {sources.map((source) => (
            <SourceItem
              key={source.n}
              source={source}
              onOpen={() => onOpenSource(source)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
