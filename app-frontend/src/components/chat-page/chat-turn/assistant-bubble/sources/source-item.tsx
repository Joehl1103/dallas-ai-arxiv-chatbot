// chat-page/chat-turn/assistant-bubble/sources/source-item.tsx

import { useState } from "react";
import SourceDialog from "./source-dialog";
import type { Source } from "@/lib/types";

/**
 * A single cited source, rendered as a clickable chip: a numbered square,
 * the paper title, and a section tag beneath it. Clicking the chip opens
 * the Source dialog with the full retrieved chunk. The citation number
 * matches the [n] markers in the answer text.
 */
export default function SourceItem({ source }: { source: Source }) {
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <li>
      <button
        type="button"
        onClick={() => setDialogOpen(true)}
        className="flex max-w-[250px] items-center gap-2.5 rounded-[10px] border border-border bg-card px-2.5 py-1.5 text-left"
      >
        {/* Numbered square, matches the [n] marker in the answer text */}
        <span
          aria-hidden="true"
          className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-accent text-[11px] font-semibold"
        >
          {source.n}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[12.5px] font-medium text-foreground">
            {source.title}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">
            {source.section}
          </span>
        </span>
      </button>

      {dialogOpen && (
        <SourceDialog source={source} onClose={() => setDialogOpen(false)} />
      )}
    </li>
  );
}
