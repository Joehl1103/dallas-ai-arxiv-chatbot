// reference-sidebar.test.tsx
//
// The reference sidebar (chat only) lists the corpus's papers and can be
// collapsed/expanded via a toggle button, per the design. Each row shows the
// paper title and its arXiv id. Titles come from the hardcoded CORPUS_PAPERS
// fixture (see lib/arxiv-ids.ts) — an interim source until dynamic arXiv
// fetching lands (issue #65). These tests lock the rendered rows against that
// fixture; they must be updated when #65 swaps in a live data source.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReferenceSidebar from "./index";
import { CORPUS_PAPERS } from "@/lib/arxiv-ids";

afterEach(() => {
  cleanup();
});

describe("ReferenceSidebar", () => {
  it("lists each corpus paper's title", () => {
    render(<ReferenceSidebar />);

    for (const paper of CORPUS_PAPERS) {
      expect(screen.getByText(paper.title)).toBeInTheDocument();
    }
  });

  it("shows each paper's arXiv id", () => {
    render(<ReferenceSidebar />);

    for (const paper of CORPUS_PAPERS) {
      expect(screen.getByText(`arXiv:${paper.arxivId}`)).toBeInTheDocument();
    }
  });

  it("is expanded by default", () => {
    render(<ReferenceSidebar />);

    expect(screen.getByText(CORPUS_PAPERS[0].title)).toBeVisible();
  });

  it("collapses when the toggle button is clicked", async () => {
    render(<ReferenceSidebar />);

    await userEvent.click(
      screen.getByRole("button", { name: /toggle papers/i }),
    );

    expect(
      screen.queryByText(CORPUS_PAPERS[0].title),
    ).not.toBeInTheDocument();
  });

  it("expands again when the toggle is clicked a second time", async () => {
    render(<ReferenceSidebar />);
    const toggle = screen.getByRole("button", { name: /toggle papers/i });

    await userEvent.click(toggle);
    await userEvent.click(toggle);

    expect(screen.getByText(CORPUS_PAPERS[0].title)).toBeInTheDocument();
  });
});
