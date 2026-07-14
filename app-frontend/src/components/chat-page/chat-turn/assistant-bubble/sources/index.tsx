// chat-page/chat-turn/assistant-bubble/sources/index.tsx

import SourceItem from "./source-item";
import type { Source } from "@/lib/types";

/**
 * The sources block shown beneath an assistant answer: a wrapping row of
 * source chips, matching the design. Renders nothing when there are no
 * sources, so it is safe to always include in the bubble.
 */
export default function Sources({ sources }: { sources?: Source[] }) {
  if (!sources || sources.length === 0) {
    return null;
  }

  return (
    <ul className="mt-0.5 flex flex-wrap gap-2">
      {sources.map((source) => (
        <SourceItem key={source.n} source={source} />
      ))}
    </ul>
  );
}
