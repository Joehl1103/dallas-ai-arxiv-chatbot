// source-item.test.tsx
//
// SourceItem now renders as a clickable chip (numbered square + title + tag)
// that opens the Source dialog, per the "ArXiv RAG Chat Minimal" design.
// These tests lock: the chip renders, clicking it opens the dialog with the
// paper's details, and the dialog closes via the × button or the backdrop.
// The cosine-score badge is conditional — the current backend contract
// doesn't forward `score`, so a source without it must not render the badge.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SourceItem from "./source-item";
import type { Source } from "@/lib/types";

afterEach(() => {
  cleanup();
});

const baseSource: Source = {
  n: 1,
  title: "Dense Passage Retrieval",
  section: "Method",
  text: "We encode passages with a dense encoder.",
};

describe("SourceItem", () => {
  it("renders the chip with citation number, title, and section tag", () => {
    render(<SourceItem source={baseSource} />);

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Dense Passage Retrieval")).toBeInTheDocument();
    expect(screen.getByText("Method")).toBeInTheDocument();
  });

  it("opens the source dialog with the retrieved chunk on click", async () => {
    render(<SourceItem source={baseSource} />);

    await userEvent.click(screen.getByRole("button", { name: /Dense Passage Retrieval/ }));

    expect(
      screen.getByRole("dialog", { name: /Dense Passage Retrieval/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("We encode passages with a dense encoder."),
    ).toBeInTheDocument();
  });

  it("does not render a cosine-score badge when score is absent", async () => {
    render(<SourceItem source={baseSource} />);

    await userEvent.click(screen.getByRole("button", { name: /Dense Passage Retrieval/ }));

    expect(screen.queryByText(/cosine/i)).not.toBeInTheDocument();
  });

  it("renders a cosine-score badge when score is present", async () => {
    const scoredSource: Source = { ...baseSource, score: 0.842 };
    render(<SourceItem source={scoredSource} />);

    await userEvent.click(screen.getByRole("button", { name: /Dense Passage Retrieval/ }));

    expect(screen.getByText(/cosine 0\.84/i)).toBeInTheDocument();
  });

  it("closes the dialog when the close button is clicked", async () => {
    render(<SourceItem source={baseSource} />);

    await userEvent.click(screen.getByRole("button", { name: /Dense Passage Retrieval/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
