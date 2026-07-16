// source-panel.test.tsx
//
// The docked source detail panel (issue #73) shows the source number, title,
// section, and the retrieved chunk, and closes via the × button or Escape.
// It replaces the old center-modal SourceDialog. These tests lock its content
// and its close affordances.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SourcePanel from "./source-panel";
import type { Source } from "@/lib/types";

afterEach(() => {
  cleanup();
});

const source: Source = {
  n: 2,
  title: "Dense Passage Retrieval",
  section: "5.3 Qualitative Analysis",
  text: "We compare passages retrieved by DPR and BM25.",
};

describe("SourcePanel", () => {
  it("shows the source number, title, section, and retrieved chunk", () => {
    render(<SourcePanel source={source} onClose={vi.fn()} />);

    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Dense Passage Retrieval")).toBeInTheDocument();
    expect(screen.getByText("5.3 Qualitative Analysis")).toBeInTheDocument();
    expect(
      screen.getByText("We compare passages retrieved by DPR and BM25."),
    ).toBeInTheDocument();
  });

  it("calls onClose when the × button is clicked", async () => {
    const onClose = vi.fn();
    render(<SourcePanel source={source} onClose={onClose} />);

    await userEvent.click(screen.getByRole("button", { name: /close/i }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("calls onClose when Escape is pressed", async () => {
    const onClose = vi.fn();
    render(<SourcePanel source={source} onClose={onClose} />);

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledOnce();
  });
});
