// citations.test.ts
//
// parseCitations() splits an answer string into an ordered list of segments:
// plain-text runs and [n] citation markers. The chat bubble walks this list to
// render text as-is and each [n] as a clickable superscript badge that opens
// the matching source. These tests are the behavioral spec for that split.

import { describe, it, expect } from "vitest";
import { parseCitations } from "./citations";

describe("parseCitations", () => {
  it("returns a single text segment when there are no markers", () => {
    const segments = parseCitations("DPR uses dense embeddings.");

    expect(segments).toEqual([
      { kind: "text", value: "DPR uses dense embeddings." },
    ]);
  });

  it("splits a trailing [n] marker off the preceding text", () => {
    const segments = parseCitations("DPR uses dense embeddings. [1]");

    expect(segments).toEqual([
      { kind: "text", value: "DPR uses dense embeddings. " },
      { kind: "citation", n: 1 },
    ]);
  });

  it("handles a marker between two text runs", () => {
    const segments = parseCitations("Self-Rag [3] adds reflection tokens.");

    expect(segments).toEqual([
      { kind: "text", value: "Self-Rag " },
      { kind: "citation", n: 3 },
      { kind: "text", value: " adds reflection tokens." },
    ]);
  });

  it("splits adjacent markers into separate citation segments", () => {
    const segments = parseCitations("Self-Rag [3][4] outperforms baselines.");

    expect(segments).toEqual([
      { kind: "text", value: "Self-Rag " },
      { kind: "citation", n: 3 },
      { kind: "citation", n: 4 },
      { kind: "text", value: " outperforms baselines." },
    ]);
  });

  it("parses multi-digit citation numbers", () => {
    const segments = parseCitations("See prior work [12].");

    expect(segments).toEqual([
      { kind: "text", value: "See prior work " },
      { kind: "citation", n: 12 },
      { kind: "text", value: "." },
    ]);
  });

  it("leaves non-numeric bracket text untouched as plain text", () => {
    const segments = parseCitations("An array [i] and a note [TODO].");

    expect(segments).toEqual([
      { kind: "text", value: "An array [i] and a note [TODO]." },
    ]);
  });

  it("returns an empty list for an empty string", () => {
    expect(parseCitations("")).toEqual([]);
  });
});
