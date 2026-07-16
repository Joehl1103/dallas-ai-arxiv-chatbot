// source-item.test.tsx
//
// SourceItem is now a row in the collapsible Sources section (issue #73): a
// citation number + title + section that calls `onOpen` when clicked. It no
// longer owns a dialog — opening the docked panel is the parent's job, so
// these tests lock the row's rendering and its click callback only.

import { describe, it, expect, vi, afterEach } from "vitest";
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
  it("renders the row with citation number, title, and section", () => {
    render(<SourceItem source={baseSource} onOpen={vi.fn()} />);

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Dense Passage Retrieval")).toBeInTheDocument();
    expect(screen.getByText("Method")).toBeInTheDocument();
  });

  it("calls onOpen when the row is clicked", async () => {
    const onOpen = vi.fn();
    render(<SourceItem source={baseSource} onOpen={onOpen} />);

    await userEvent.click(
      screen.getByRole("button", { name: /Dense Passage Retrieval/ }),
    );

    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("does not render the retrieved chunk text (that lives in the panel)", () => {
    render(<SourceItem source={baseSource} onOpen={vi.fn()} />);

    expect(
      screen.queryByText("We encode passages with a dense encoder."),
    ).not.toBeInTheDocument();
  });
});
