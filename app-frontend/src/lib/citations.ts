// citations.ts
//
// The assistant answer arrives as a plain string that may contain bracketed
// [n] citation markers (e.g. "Self-Rag [3][4] outperforms DPR [2]."). The chat
// bubble needs to render the prose verbatim but turn each [n] into a clickable
// superscript badge. parseCitations() does the splitting so the component can
// stay a dumb walk over the result — no regex or index math in the JSX.

// One piece of a parsed answer: either a run of plain text or a single citation
// marker carrying its number. The component renders "text" as-is and "citation"
// as a badge that opens source `n`.
export type CitationSegment =
  | { kind: "text"; value: string }
  | { kind: "citation"; n: number };

// Matches a bracketed run of one or more digits, e.g. "[1]" or "[12]". The
// capture group holds just the digits so we can turn them into a number.
// Non-numeric brackets like "[i]" or "[TODO]" deliberately do not match, so
// they fall through as ordinary text.
const CITATION_MARKER = /\[(\d+)\]/g;

/**
 * Split an answer string into an ordered list of text and citation segments.
 *
 * Walks the string with a global regex, emitting a "text" segment for the run
 * before each marker and a "citation" segment for the marker itself. Adjacent
 * markers (e.g. "[3][4]") yield back-to-back citation segments with no empty
 * text run between them. An empty input yields an empty list.
 */
export function parseCitations(answer: string): CitationSegment[] {
  const segments: CitationSegment[] = [];

  // Tracks where the previous marker ended, so the next text run starts there.
  let lastIndex = 0;

  // Each iteration finds the next [n] marker. `match.index` is where the
  // marker starts; the text before it (if any) is a plain-text segment.
  let match = CITATION_MARKER.exec(answer);
  while (match !== null) {
    const markerStart = match.index;
    if (markerStart > lastIndex) {
      const textBefore = answer.slice(lastIndex, markerStart);
      segments.push({ kind: "text", value: textBefore });
    }

    const citationNumber = Number(match[1]);
    segments.push({ kind: "citation", n: citationNumber });

    // Advance past this marker before looking for the next one.
    lastIndex = markerStart + match[0].length;
    match = CITATION_MARKER.exec(answer);
  }

  // Whatever text follows the last marker (or the whole string, if there were
  // no markers) is a final text segment.
  if (lastIndex < answer.length) {
    const trailingText = answer.slice(lastIndex);
    segments.push({ kind: "text", value: trailingText });
  }

  return segments;
}
