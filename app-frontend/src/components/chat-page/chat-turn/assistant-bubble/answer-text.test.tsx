// answer-text.test.tsx
//
// AnswerText renders the assistant answer string, turning inline [n] markers
// into clickable blue superscript citation chips. A chip opens the source
// whose `n` matches; when no source matches (or none were provided) the [n]
// stays as plain text so nothing is fabricated. These tests are the spec.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AnswerText from "./answer-text";
import type { Source } from "@/lib/types";

afterEach(() => {
  cleanup();
});

const sources: Source[] = [
  {
    n: 1,
    title: "Dense Passage Retrieval",
    section: "Method",
    text: "chunk one",
  },
  { n: 2, title: "Self-Rag", section: "Results", text: "chunk two" },
];

describe("AnswerText", () => {
  it("renders the answer text verbatim", () => {
    render(
      <AnswerText
        content="DPR uses dense embeddings. [1]"
        sources={sources}
        onOpenSource={vi.fn()}
      />,
    );

    expect(screen.getByText(/DPR uses dense embeddings\./)).toBeInTheDocument();
  });

  it("renders a [n] marker as a clickable citation chip", () => {
    render(
      <AnswerText
        content="DPR uses dense embeddings. [1]"
        sources={sources}
        onOpenSource={vi.fn()}
      />,
    );

    // The chip is a button labelled for the source it opens.
    const chip = screen.getByRole("button", { name: /source 1/i });
    expect(chip).toHaveTextContent("1");
  });

  it("calls onOpenSource with the matching source when a chip is clicked", async () => {
    const onOpenSource = vi.fn();
    render(
      <AnswerText
        content="Self-Rag adds reflection tokens. [2]"
        sources={sources}
        onOpenSource={onOpenSource}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /source 2/i }));

    expect(onOpenSource).toHaveBeenCalledWith(sources[1]);
  });

  it("renders adjacent markers as two separate chips", () => {
    render(
      <AnswerText
        content="Self-Rag [1][2] outperforms baselines."
        sources={sources}
        onOpenSource={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: /source 1/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /source 2/i }),
    ).toBeInTheDocument();
  });

  it("leaves a [n] with no matching source as plain text (no chip)", () => {
    render(
      <AnswerText
        content="See prior work [9]."
        sources={sources}
        onOpenSource={vi.fn()}
      />,
    );

    // No chip for the unmatched marker...
    expect(
      screen.queryByRole("button", { name: /source 9/i }),
    ).not.toBeInTheDocument();
    // ...and the literal marker survives in the text.
    expect(screen.getByText(/\[9\]/)).toBeInTheDocument();
  });

  it("renders plain text with no chips when there are no sources", () => {
    render(
      <AnswerText
        content="A plain answer with no markers."
        onOpenSource={vi.fn()}
      />,
    );

    expect(
      screen.getByText("A plain answer with no markers."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  // --- LaTeX math (issue #110) -------------------------------------------

  // NB: math delimiters must be passed via a JS string ({"...\\(..."}) rather
  // than a plain JSX attribute — a double-quoted JSX attribute does not process
  // backslash escapes, so "\\(" there would reach the component as two literal
  // backslashes, not the single-backslash delimiter the real wire carries.
  it("typesets inline \\( ... \\) math instead of showing raw source", () => {
    const { container } = render(
      <AnswerText
        content={"The loss \\(L(q, p)\\) is defined."}
        onOpenSource={vi.fn()}
      />,
    );

    // KaTeX emits a .katex wrapper for the typeset expression...
    expect(container.querySelector(".katex")).toBeInTheDocument();
    // ...and the raw delimiters do not survive in the rendered text.
    expect(container.textContent).not.toContain("\\(");
    expect(container.textContent).not.toContain("\\)");
    // The surrounding prose still reads normally.
    expect(screen.getByText(/is defined\./)).toBeInTheDocument();
  });

  it("renders display \\[ ... \\] math as a centered display block", () => {
    const { container } = render(
      <AnswerText
        content={"Shown here: \\[ E = mc^2 \\]"}
        onOpenSource={vi.fn()}
      />,
    );

    // Display mode produces the .katex-display wrapper.
    expect(container.querySelector(".katex-display")).toBeInTheDocument();
    expect(container.textContent).not.toContain("\\[");
  });

  it("keeps [n] citation chips working alongside math", () => {
    const { container } = render(
      <AnswerText
        content={"The loss \\(L\\) is minimized. [1]"}
        sources={sources}
        onOpenSource={vi.fn()}
      />,
    );

    expect(container.querySelector(".katex")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /source 1/i }),
    ).toBeInTheDocument();
  });

  it("does not turn a [n] inside a formula into a chip", () => {
    render(
      <AnswerText
        content={"A vector \\( v[1] + v[2] \\) sums entries."}
        sources={sources}
        onOpenSource={vi.fn()}
      />,
    );

    // The bracket lives inside the math, so no citation chip is produced for it.
    expect(
      screen.queryByRole("button", { name: /source 1/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("degrades gracefully on malformed LaTeX without crashing the bubble", () => {
    const { container } = render(
      <AnswerText
        content={"Broken \\(\\frac{a}{\\) but the rest renders."}
        onOpenSource={vi.fn()}
      />,
    );

    // throwOnError: false keeps KaTeX from throwing: the bad expression renders
    // in KaTeX's error style showing its raw source, and the surrounding prose
    // (and the answer as a whole) still renders.
    const errored = container.querySelector(".katex-error");
    expect(errored).toBeInTheDocument();
    expect(errored).toHaveTextContent("\\frac{a}{");
    expect(screen.getByText(/but the rest renders\./)).toBeInTheDocument();
  });
});
