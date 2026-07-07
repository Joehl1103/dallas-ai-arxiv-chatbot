// chat-page/chat-turn/assistant-bubble/sources/index.tsx

import SourceItem from "./source-item";
import type { Source } from "@/lib/types";

/**
 * The sources block shown beneath an assistant answer. Renders nothing when
 * there are no sources, so it is safe to always include in the bubble.
 */
export default function Sources({ sources }: { sources?: Source[] }) {
  if (!sources || sources.length === 0) {
    return null;
  }

  return (
    <div className="mt-3">
      <p className="mb-1 text-xs font-semibold text-muted-foreground">
        Sources
      </p>
      <ul className="flex flex-col gap-2">
        {sources.map((source) => (
          <SourceItem key={source.n} source={source} />
        ))}
      </ul>
    </div>
  );
}
