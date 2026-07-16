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
});
