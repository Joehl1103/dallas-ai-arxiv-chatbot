// chat-page/chat-turn/assistant-bubble/sources/source-item.tsx

import type { Source } from "@/lib/types";

/**
 * A single cited source: [n] title · section, with the snippet beneath.
 * Presentational only — the citation number matches the [n] markers in the
 * answer text.
 */
export default function SourceItem({ source }: { source: Source }) {
  return (
    <li className="border-t border-border pt-2">
      {/* Citation line: [n] title · section */}
      <p className="text-xs font-medium text-foreground">
        [{source.n}] {source.title}
        <span className="text-muted-foreground"> · {source.section}</span>
      </p>
      {/* The snippet text backing the citation */}
      <p className="mt-1 text-xs text-muted-foreground">{source.text}</p>
    </li>
  );
}
