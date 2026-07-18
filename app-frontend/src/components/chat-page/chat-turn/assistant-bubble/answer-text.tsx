// chat-page/chat-turn/assistant-bubble/answer-text.tsx
//
// Renders the assistant answer string with LaTeX math (issue #110) and inline
// citations (issue #73). The answer arrives as plain text that may contain both
// delimited math (`\( ... \)` inline, `\[ ... \]` display) and bracketed [n]
// citation markers.
//
// The render is a two-level walk:
//   1. parseMathSegments splits the answer into math and prose chunks.
//   2. math chunks are typeset by KaTeX (throwOnError: false — a bad expression
//      shows its raw source instead of crashing the bubble).
//   3. prose chunks go through the *unchanged* parseCitations + CitationChip
//      walk, so a [n] renders as a clickable blue superscript chip. Because only
//      prose is passed to parseCitations, a [n] inside a formula is never turned
//      into a chip.
//
// Graceful degradation: a [n] whose number has no matching source (or when the
// answer carried no sources at all) is left as the literal text "[n]" — the UI
// never invents a source it doesn't have.

import katex from "katex";
// KaTeX ships its own stylesheet; without it the typeset output is unstyled.
import "katex/dist/katex.min.css";
import { parseCitations } from "@/lib/citations";
import { parseMathSegments } from "@/lib/math-segments";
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
      {parseMathSegments(content).map((segment, index) => {
        // Math run: typeset with KaTeX. Display mode centers as a block.
        if (segment.kind === "math") {
          return (
            <MathSpan
              key={index}
              value={segment.value}
              display={segment.display}
            />
          );
        }

        // Prose run: hand it to the existing citation walk, keyed under this
        // segment so keys stay unique across the whole answer.
        return renderProse(segment.value, index, findSource, onOpenSource);
      })}
    </span>
  );
}

// Walk a prose chunk into text runs and citation chips. This is the original
// issue #73 behavior, unchanged — it just now runs per prose chunk instead of
// over the whole answer, so math the outer walk peeled off never reaches it.
function renderProse(
  prose: string,
  segmentIndex: number,
  findSource: (n: number) => Source | undefined,
  onOpenSource: (source: Source) => void,
) {
  return parseCitations(prose).map((segment, index) => {
    const key = `${segmentIndex}:${index}`;

    // Plain-text run: render as-is.
    if (segment.kind === "text") {
      return <span key={key}>{segment.value}</span>;
    }

    // Citation marker: render a chip if we have the source, otherwise fall back
    // to the literal "[n]" so nothing is fabricated.
    const source = findSource(segment.n);
    if (source === undefined) {
      return <span key={key}>[{segment.n}]</span>;
    }

    return (
      <CitationChip
        key={key}
        n={segment.n}
        onClick={() => onOpenSource(source)}
      />
    );
  });
}

// A single math expression typeset by KaTeX. `throwOnError: false` makes a
// malformed expression render its raw source (in KaTeX's error style) rather
// than throwing and taking the whole chat bubble down with it. The generated
// HTML comes from the LaTeX source, not from arbitrary user HTML.
function MathSpan({ value, display }: { value: string; display: boolean }) {
  const html = katex.renderToString(value, {
    throwOnError: false,
    displayMode: display,
  });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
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
