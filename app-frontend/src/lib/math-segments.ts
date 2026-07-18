// math-segments.ts
//
// The assistant answer arrives as a plain string that may contain LaTeX math:
// inline `\( ... \)` and display `\[ ... \]`. The chat bubble typesets the math
// with KaTeX while leaving the surrounding prose (and its [n] citation markers)
// untouched. parseMathSegments() does the splitting so the component can stay a
// dumb walk over the result — math chunks go to KaTeX, prose chunks go to the
// existing parseCitations + CitationChip walk.
//
// Deliberately narrow scope (issue #110): only `\(...\)` and `\[...\]`. Single
// `$` is excluded so dollar amounts like "$5" are never mistaken for math.

// One piece of a parsed answer: either a run of prose (which may still hold [n]
// citation markers, handled downstream) or a single math expression. `value`
// holds the LaTeX source *without* its delimiters; `display` is true for
// `\[...\]` display equations and false for inline `\(...\)`.
export type MathSegment =
  | { kind: "prose"; value: string }
  | { kind: "math"; value: string; display: boolean };

// Matches a delimited math run: display `\[ ... \]` OR inline `\( ... \)`. The
// content is captured lazily so the first closing delimiter ends the run, and
// [\s\S] lets a display equation span multiple lines. In a JS string the wire
// delimiters are a single backslash (`\(`), so each literal backslash is one
// `\\` in this regex. Capture group 1 holds display content, group 2 inline —
// exactly one is defined per match, which tells us which delimiter fired.
const MATH_DELIMITER = /\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)/g;

/**
 * Split an answer string into an ordered list of prose and math segments.
 *
 * Walks the string with a global regex, emitting a "prose" segment for the run
 * before each math delimiter and a "math" segment for the delimited expression
 * itself (delimiters stripped). Text with no math yields a single prose
 * segment; an empty input yields an empty list. A bracketed `[n]` citation
 * marker never matches here — the math delimiters require a leading backslash —
 * so citations stay in prose where parseCitations can find them.
 */
export function parseMathSegments(answer: string): MathSegment[] {
  const segments: MathSegment[] = [];

  // Tracks where the previous match ended, so the next prose run starts there.
  let lastIndex = 0;

  // matchAll returns a fresh iterator each call, so there is no shared
  // `lastIndex` state on the regex object to get out of sync.
  for (const match of answer.matchAll(MATH_DELIMITER)) {
    const matchStart = match.index;
    if (matchStart > lastIndex) {
      segments.push({
        kind: "prose",
        value: answer.slice(lastIndex, matchStart),
      });
    }

    // Group 1 is display content, group 2 is inline; whichever is defined tells
    // us the mode. (An empty expression like `\(\)` captures "", still defined.)
    const isDisplay = match[1] !== undefined;
    const value = isDisplay ? match[1] : match[2];
    segments.push({ kind: "math", value, display: isDisplay });

    // Advance past this expression before looking for the next one.
    lastIndex = matchStart + match[0].length;
  }

  // Whatever prose follows the last expression (or the whole string, if there
  // were no expressions) is a final prose segment.
  if (lastIndex < answer.length) {
    segments.push({ kind: "prose", value: answer.slice(lastIndex) });
  }

  return segments;
}
