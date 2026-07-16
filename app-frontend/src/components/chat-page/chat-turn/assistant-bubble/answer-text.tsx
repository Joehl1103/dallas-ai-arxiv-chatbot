// chat-page/chat-turn/assistant-bubble/answer-text.tsx
//
// Renders the assistant answer string with inline citations (issue #73). The
// answer arrives as plain text that may contain bracketed [n] markers; this
// component walks the parsed segments and renders each [n] as a clickable blue
// superscript chip that opens the matching source in the docked panel.
//
// Graceful degradation: a [n] whose number has no matching source (or when the
// answer carried no sources at all) is left as the literal text "[n]" — the UI
// never invents a source it doesn't have.

import { parseCitations } from "@/lib/citations";
import type { Source } from "@/lib/types";

export default function AnswerText({
  content,
  sources,
  onOpenSource,
}: {
  content: string;
  sources?: Source[];
  onOpenSource: (source: Source) => void;
}) {
  const segments = parseCitations(content);

  // Look up the source backing a given citation number, or undefined if none
  // matches. Kept as a plain helper so the render map below reads clearly.
  function findSource(n: number): Source | undefined {
    if (!sources) {
      return undefined;
    }
    return sources.find((source) => source.n === n);
  }

  return (
    <span style={{ whiteSpace: "pre-wrap" }}>
      {segments.map((segment, index) => {
        // Plain-text run: render as-is.
        if (segment.kind === "text") {
          return <span key={index}>{segment.value}</span>;
        }

        // Citation marker: render a chip if we have the source, otherwise fall
        // back to the literal "[n]" so nothing is fabricated.
        const source = findSource(segment.n);
        if (source === undefined) {
          return <span key={index}>[{segment.n}]</span>;
        }

        return (
          <CitationChip
            key={index}
            n={segment.n}
            onClick={() => onOpenSource(source)}
          />
        );
      })}
    </span>
  );
}

// A single inline citation chip: a small blue superscript badge showing the
// citation number. Clicking it opens the matching source in the docked panel.
function CitationChip({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <button
      type="button"
      title={`Open source ${n}`}
      aria-label={`Open source ${n}`}
      onClick={onClick}
      className="relative -top-px mx-px inline-flex h-4 min-w-4 items-center justify-center rounded-[5px] px-1 text-[10.5px] font-semibold leading-none tabular-nums"
      style={{
        background: "var(--citation-chip-bg)",
        color: "var(--citation-chip-fg)",
      }}
    >
      {n}
    </button>
  );
}
