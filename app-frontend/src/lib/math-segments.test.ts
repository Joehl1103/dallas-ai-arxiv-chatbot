// math-segments.test.ts
//
// parseMathSegments() splits an answer string into an ordered list of segments:
// prose runs and LaTeX math expressions (inline `\(...\)` and display
// `\[...\]`). The chat bubble walks this list to typeset math with KaTeX while
// handing prose to the existing citation walk. These tests are that spec.

import { describe, it, expect } from "vitest";
import { parseMathSegments } from "./math-segments";

describe("parseMathSegments", () => {
  it("returns a single prose segment when there is no math", () => {
    const segments = parseMathSegments("DPR uses dense embeddings.");

    expect(segments).toEqual([
      { kind: "prose", value: "DPR uses dense embeddings." },
    ]);
  });

  it("splits an inline \\( ... \\) expression off the surrounding prose", () => {
    const segments = parseMathSegments("The loss \\(L(q, p)\\) is defined.");

    expect(segments).toEqual([
      { kind: "prose", value: "The loss " },
      { kind: "math", value: "L(q, p)", display: false },
      { kind: "prose", value: " is defined." },
    ]);
  });

  it("splits a display \\[ ... \\] expression as display math", () => {
    const segments = parseMathSegments("As shown:\n\\[ E = mc^2 \\]\nabove.");

    expect(segments).toEqual([
      { kind: "prose", value: "As shown:\n" },
      { kind: "math", value: " E = mc^2 ", display: true },
      { kind: "prose", value: "\nabove." },
    ]);
  });

  it("handles a mix of inline and display math", () => {
    const segments = parseMathSegments(
      "Given \\(x\\) then \\[ y = x^2 \\] holds.",
    );

    expect(segments).toEqual([
      { kind: "prose", value: "Given " },
      { kind: "math", value: "x", display: false },
      { kind: "prose", value: " then " },
      { kind: "math", value: " y = x^2 ", display: true },
      { kind: "prose", value: " holds." },
    ]);
  });

  it("keeps a display equation that spans multiple lines in one segment", () => {
    const segments = parseMathSegments("\\[ a \\\\\n b \\]");

    expect(segments).toEqual([
      { kind: "math", value: " a \\\\\n b ", display: true },
    ]);
  });

  it("does not treat a [n] citation marker as math", () => {
    const segments = parseMathSegments("Self-Rag [3] outperforms DPR [2].");

    expect(segments).toEqual([
      { kind: "prose", value: "Self-Rag [3] outperforms DPR [2]." },
    ]);
  });

  it("keeps a [n] that sits inside a formula as part of the math", () => {
    const segments = parseMathSegments("\\( a[2] + b \\)");

    expect(segments).toEqual([
      { kind: "math", value: " a[2] + b ", display: false },
    ]);
  });

  it("captures an empty inline expression as empty math", () => {
    const segments = parseMathSegments("before \\(\\) after");

    expect(segments).toEqual([
      { kind: "prose", value: "before " },
      { kind: "math", value: "", display: false },
      { kind: "prose", value: " after" },
    ]);
  });

  it("returns an empty list for an empty string", () => {
    expect(parseMathSegments("")).toEqual([]);
  });
});
