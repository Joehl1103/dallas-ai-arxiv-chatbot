// reference-sidebar.test.tsx
//
// The reference sidebar (chat only) lists the corpus's papers and can be
// collapsed/expanded via a toggle button. Papers now come from useCorpus
// (GET /api/corpus via lib/api.ts) instead of the old hardcoded fixture
// module deleted in issue #65 — every row shows a real title, a status dot
// reflecting real indexed status, and a chevron that expands to reveal the
// paper's real arXiv abstract.

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import ReferenceSidebar from "./index";
import * as api from "@/lib/api";
import type { CorpusResponse } from "@/lib/types";

// Two papers: one indexed with a real abstract, one not yet indexed with
// empty metadata fields (the agent's graceful-degradation shape).
const sampleCorpus: CorpusResponse = {
  papers: [
    {
      arxiv_id: "2004.04906",
      title: "Dense Passage Retrieval for Open-Domain Question Answering",
      abstract:
        "Open-domain question answering relies on efficient passage retrieval.",
      authors: ["Vladimir Karpukhin"],
      published: "2020-04-10T17:59:15Z",
      indexed: true,
    },
    {
      arxiv_id: "2002.08909",
      title: "REALM: Retrieval-Augmented Language Model Pre-Training",
      abstract: "",
      authors: [],
      published: "",
      indexed: false,
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ReferenceSidebar calls useNavigate, which requires a Router ancestor.
function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={["/chat"]}>
      <Routes>
        <Route path="/chat" element={<ReferenceSidebar />} />
        <Route path="/sources" element={<div>Sources page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ReferenceSidebar", () => {
  it("lists each corpus paper's title once loaded", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();

    for (const paper of sampleCorpus.papers) {
      expect(await screen.findByText(paper.title)).toBeInTheDocument();
    }
  });

  it("shows each paper's arXiv id", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();

    for (const paper of sampleCorpus.papers) {
      expect(
        await screen.findByText(`arXiv:${paper.arxiv_id}`),
      ).toBeInTheDocument();
    }
  });

  it("is expanded by default", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();

    expect(await screen.findByText(sampleCorpus.papers[0].title)).toBeVisible();
  });

  it("collapses when the toggle button is clicked", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();
    await screen.findByText(sampleCorpus.papers[0].title);

    await userEvent.click(
      screen.getByRole("button", { name: /toggle papers/i }),
    );

    expect(
      screen.queryByText(sampleCorpus.papers[0].title),
    ).not.toBeInTheDocument();
  });

  it("expands again when the toggle is clicked a second time", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();
    await screen.findByText(sampleCorpus.papers[0].title);
    const toggle = screen.getByRole("button", { name: /toggle papers/i });

    await userEvent.click(toggle);
    await userEvent.click(toggle);

    expect(screen.getByText(sampleCorpus.papers[0].title)).toBeInTheDocument();
  });

  it("shows a green status dot for an indexed paper and a grey one otherwise", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();
    await screen.findByText(sampleCorpus.papers[0].title);

    const indexedDot = screen.getByTestId("status-dot-2004.04906");
    const notIndexedDot = screen.getByTestId("status-dot-2002.08909");
    expect(indexedDot.className).toMatch(/green/);
    expect(notIndexedDot.className).not.toMatch(/green/);
  });

  it("reveals the real abstract when a row's chevron is clicked", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();
    await screen.findByText(sampleCorpus.papers[0].title);

    // The abstract is not shown until the row is expanded.
    expect(
      screen.queryByText(sampleCorpus.papers[0].abstract),
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", {
        name: /expand abstract for arxiv:2004\.04906/i,
      }),
    );

    expect(
      screen.getByText(sampleCorpus.papers[0].abstract),
    ).toBeInTheDocument();
  });

  it("shows a fallback message instead of an empty abstract when metadata is missing", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();
    await screen.findByText(sampleCorpus.papers[1].title);

    await userEvent.click(
      screen.getByRole("button", {
        name: /expand abstract for arxiv:2002\.08909/i,
      }),
    );

    expect(screen.getByText(/abstract unavailable/i)).toBeInTheDocument();
  });

  it("shows a loading state while the corpus is being fetched", () => {
    vi.spyOn(api, "fetchCorpus").mockReturnValue(
      new Promise<CorpusResponse>(() => {}),
    );
    renderSidebar();

    expect(screen.getByText(/loading papers/i)).toBeInTheDocument();
  });

  it("shows an error state when the corpus fetch fails", async () => {
    vi.spyOn(api, "fetchCorpus").mockRejectedValue(new Error("boom"));
    renderSidebar();

    await waitFor(() => {
      expect(screen.getByText(/couldn't load papers/i)).toBeInTheDocument();
    });
  });

  it("navigates to the sources page when 'View sources' is clicked", async () => {
    renderSidebar();

    await userEvent.click(
      screen.getByRole("button", { name: /view sources/i }),
    );

    expect(screen.getByText("Sources page")).toBeInTheDocument();
  });
});
