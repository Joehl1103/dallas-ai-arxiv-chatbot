// sources.test.tsx
//
// The Sources section shown beneath an assistant answer (issue #73): a
// collapsible "SOURCES · n" header with a Hide/Show toggle, listing each
// source's title + section as clickable rows. It starts COLLAPSED (honoring
// #67, which overrides the mockup's default-open state) and opens the docked
// panel via onOpenSource when a row is clicked.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Sources from "./index";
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

describe("Sources", () => {
  it("renders nothing when there are no sources", () => {
    const { container } = render(
      <Sources sources={[]} onOpenSource={vi.fn()} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("shows a SOURCES header with the source count", () => {
    render(<Sources sources={sources} onOpenSource={vi.fn()} />);

    expect(screen.getByText(/sources/i)).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("starts collapsed: source rows are hidden until expanded", () => {
    render(<Sources sources={sources} onOpenSource={vi.fn()} />);

    // Collapsed by default — no source titles visible yet.
    expect(
      screen.queryByText("Dense Passage Retrieval"),
    ).not.toBeInTheDocument();
    // The toggle invites the user to Show them.
    expect(
      screen.getByRole("button", { name: /show|sources/i }),
    ).toBeInTheDocument();
  });

  it("expands to reveal titles + sections when the header is clicked", async () => {
    render(<Sources sources={sources} onOpenSource={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /sources/i }));

    expect(screen.getByText("Dense Passage Retrieval")).toBeInTheDocument();
    expect(screen.getByText("Method")).toBeInTheDocument();
    expect(screen.getByText("Self-Rag")).toBeInTheDocument();
    expect(screen.getByText("Results")).toBeInTheDocument();
  });

  it("collapses again when the header is toggled a second time", async () => {
    render(<Sources sources={sources} onOpenSource={vi.fn()} />);

    const toggle = screen.getByRole("button", { name: /sources/i });
    await userEvent.click(toggle);
    expect(screen.getByText("Dense Passage Retrieval")).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(
      screen.queryByText("Dense Passage Retrieval"),
    ).not.toBeInTheDocument();
  });

  it("calls onOpenSource with the source when a row is clicked", async () => {
    const onOpenSource = vi.fn();
    render(<Sources sources={sources} onOpenSource={onOpenSource} />);

    await userEvent.click(screen.getByRole("button", { name: /sources/i }));
    await userEvent.click(
      screen.getByRole("button", { name: /Dense Passage Retrieval/ }),
    );

    expect(onOpenSource).toHaveBeenCalledWith(sources[0]);
  });
});
