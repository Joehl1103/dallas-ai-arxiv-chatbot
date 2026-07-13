// reference-sidebar.test.tsx
//
// The reference sidebar (chat only) lists the corpus's papers and can be
// collapsed/expanded via a toggle button, per the design. The frontend has
// no backend route that returns paper titles, descriptions, or per-paper
// ingest status (see lib/arxiv-ids.ts) — only the arXiv id list. So these
// tests only lock what's real: the id list renders, and the sidebar
// collapses/expands. They must NOT assert fabricated titles/descriptions.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReferenceSidebar from "./index";
import { HARDCODED_ARXIV_IDS } from "@/lib/arxiv-ids";

afterEach(() => {
  cleanup();
});

describe("ReferenceSidebar", () => {
  it("lists the corpus's arXiv ids", () => {
    render(<ReferenceSidebar />);

    for (const id of HARDCODED_ARXIV_IDS) {
      expect(screen.getByText(id)).toBeInTheDocument();
    }
  });

  it("is expanded by default", () => {
    render(<ReferenceSidebar />);

    expect(screen.getByText(HARDCODED_ARXIV_IDS[0])).toBeVisible();
  });

  it("collapses when the toggle button is clicked", async () => {
    render(<ReferenceSidebar />);

    await userEvent.click(
      screen.getByRole("button", { name: /toggle papers/i }),
    );

    expect(screen.queryByText(HARDCODED_ARXIV_IDS[0])).not.toBeInTheDocument();
  });

  it("expands again when the toggle is clicked a second time", async () => {
    render(<ReferenceSidebar />);
    const toggle = screen.getByRole("button", { name: /toggle papers/i });

    await userEvent.click(toggle);
    await userEvent.click(toggle);

    expect(screen.getByText(HARDCODED_ARXIV_IDS[0])).toBeInTheDocument();
  });
});
