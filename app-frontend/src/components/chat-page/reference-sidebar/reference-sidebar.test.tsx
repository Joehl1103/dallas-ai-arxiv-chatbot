// reference-sidebar.test.tsx
//
// The reference sidebar (chat only) lists the corpus's INGESTED papers and
// can be collapsed/expanded via a toggle button. Papers come from useCorpus
// (GET /api/corpus via lib/api.ts) instead of the old hardcoded fixture
// module deleted in issue #65. GET /api/corpus returns the full seed set
// regardless of ingestion status, so the sidebar filters down to
// `indexed: true` papers (issue #86) — a not-yet-indexed paper must NOT
// appear here, matching the empty state shown on the Sources page. Every
// visible row shows a real title, a green status dot, and a chevron that
// expands to reveal the paper's real arXiv abstract (or a fallback when the
// arXiv metadata fetch degraded to empty).

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import ReferenceSidebar from "./index";
import { CorpusProvider } from "@/hooks/corpus-provider";
import * as api from "@/lib/api";
import type { CorpusResponse } from "@/lib/types";

// The indexed paper that should be rendered. Split out so tests can reference
// it directly without indexing into the mixed corpus below.
const indexedPaper = {
  arxiv_id: "2004.04906",
  title: "Dense Passage Retrieval for Open-Domain Question Answering",
  abstract:
    "Open-domain question answering relies on efficient passage retrieval.",
  authors: ["Vladimir Karpukhin"],
  published: "2020-04-10T17:59:15Z",
  indexed: true,
};

// A seed paper that exists in the corpus response but is NOT indexed yet
// (the agent's graceful-degradation shape: empty metadata). The sidebar must
// filter this out entirely.
const notIndexedPaper = {
  arxiv_id: "2002.08909",
  title: "REALM: Retrieval-Augmented Language Model Pre-Training",
  abstract: "",
  authors: [],
  published: "",
  indexed: false,
};

// The corpus as GET /api/corpus returns it: seed set UNION indexed, mixed
// status. The sidebar should render only `indexedPaper` from this.
const sampleCorpus: CorpusResponse = {
  papers: [indexedPaper, notIndexedPaper],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ReferenceSidebar calls useNavigate, which requires a Router ancestor.
function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={["/chat"]}>
      <CorpusProvider>
        <Routes>
          <Route path="/chat" element={<ReferenceSidebar />} />
          <Route path="/sources" element={<div>Sources page</div>} />
        </Routes>
      </CorpusProvider>
    </MemoryRouter>,
  );
}

describe("ReferenceSidebar", () => {
  it("lists each INGESTED paper's title once loaded", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();

    expect(await screen.findByText(indexedPaper.title)).toBeInTheDocument();
  });

  it("does not list a paper that is not yet indexed", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();

    // Wait for the indexed paper to render, proving the fetch resolved, then
    // assert the not-indexed paper was filtered out rather than just not-yet-
    // rendered.
    await screen.findByText(indexedPaper.title);
    expect(screen.queryByText(notIndexedPaper.title)).not.toBeInTheDocument();
  });

  it("shows the indexed paper's arXiv id", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();

    expect(
      await screen.findByText(`arXiv:${indexedPaper.arxiv_id}`),
    ).toBeInTheDocument();
  });

  it("is expanded by default", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();

    expect(await screen.findByText(indexedPaper.title)).toBeVisible();
  });

  it("collapses when the toggle button is clicked", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();
    await screen.findByText(indexedPaper.title);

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
    await screen.findByText(indexedPaper.title);
    const toggle = screen.getByRole("button", { name: /toggle papers/i });

    await userEvent.click(toggle);
    await userEvent.click(toggle);

    expect(screen.getByText(indexedPaper.title)).toBeInTheDocument();
  });

  it("shows a green status dot for a rendered (indexed) paper", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();
    await screen.findByText(indexedPaper.title);

    // Only indexed papers are rendered now, so every dot is green.
    const indexedDot = screen.getByTestId("status-dot-2004.04906");
    expect(indexedDot.className).toMatch(/green/);
  });

  it("reveals the real abstract when a row's chevron is clicked", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    renderSidebar();
    await screen.findByText(indexedPaper.title);

    // The abstract is not shown until the row is expanded.
    expect(screen.queryByText(indexedPaper.abstract)).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", {
        name: /expand abstract for arxiv:2004\.04906/i,
      }),
    );

    expect(screen.getByText(indexedPaper.abstract)).toBeInTheDocument();
  });

  it("shows a fallback message instead of an empty abstract when an indexed paper's metadata is missing", async () => {
    // An indexed paper whose arXiv metadata fetch degraded to empty fields —
    // it still renders (it's indexed) but has no abstract to show.
    const indexedNoAbstract = {
      arxiv_id: "2005.11401",
      title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
      abstract: "",
      authors: [],
      published: "",
      indexed: true,
    };
    const corpusWithMissingAbstract: CorpusResponse = {
      papers: [indexedNoAbstract],
    };
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(corpusWithMissingAbstract);
    renderSidebar();
    await screen.findByText(indexedNoAbstract.title);

    await userEvent.click(
      screen.getByRole("button", {
        name: /expand abstract for arxiv:2005\.11401/i,
      }),
    );

    expect(screen.getByText(/abstract unavailable/i)).toBeInTheDocument();
  });

  it("shows the empty state when the corpus has no indexed papers", async () => {
    // Every seed paper present but none indexed yet — the sidebar should show
    // the empty message rather than listing the seed set as if available.
    const noneIndexed: CorpusResponse = { papers: [notIndexedPaper] };
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(noneIndexed);
    renderSidebar();

    await waitFor(() => {
      expect(screen.getByText(/no papers ingested yet/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(notIndexedPaper.title)).not.toBeInTheDocument();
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
