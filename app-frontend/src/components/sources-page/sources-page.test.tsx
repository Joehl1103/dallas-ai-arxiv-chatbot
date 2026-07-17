// frontend/src/components/sources-page/sources-page.test.tsx
//
// SourcesPage lists the corpus's papers as a read-only list. Papers come
// from useCorpus (GET /api/corpus via lib/api.ts) rather than a hardcoded
// fixture — every row shows a real title, arXiv id, and links to arXiv/ar5iv.

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import SourcesPage from "./index";
import { ThemeProvider } from "@/theme";
import * as api from "@/lib/api";
import type { CorpusResponse } from "@/lib/types";
import type { ReactNode } from "react";

// Two papers, mirroring the shape GET /api/corpus actually returns.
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

// The subset of sampleCorpus that actually renders: SourcesPage filters to
// indexed papers only (issue #86), so tests asserting on "every paper shown"
// must use this rather than the full mixed-status fixture.
const indexedPapers = sampleCorpus.papers.filter((paper) => {
  return paper.indexed === true;
});

function AllProviders({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <ThemeProvider>{children}</ThemeProvider>
    </MemoryRouter>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SourcesPage", () => {
  it("renders the corpus paper titles and arXiv IDs once loaded", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    render(<SourcesPage />, { wrapper: AllProviders });

    for (const paper of indexedPapers) {
      expect(await screen.findByText(paper.title)).toBeInTheDocument();
      expect(
        screen.getByText(`arXiv:${paper.arxiv_id}`),
      ).toBeInTheDocument();
    }
  });

  it("links out to arXiv and ar5iv for each paper", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    render(<SourcesPage />, { wrapper: AllProviders });

    await screen.findByText(indexedPapers[0].title);

    const arxivLinks = screen.getAllByRole("link", {
      name: /^View .+ on arXiv$/,
    });
    const ar5ivLinks = screen.getAllByRole("link", {
      name: /^View .+ on ar5iv$/,
    });
    expect(arxivLinks.length).toBe(indexedPapers.length);
    expect(ar5ivLinks.length).toBe(indexedPapers.length);

    expect(arxivLinks[0]).toHaveAttribute(
      "href",
      `https://arxiv.org/abs/${indexedPapers[0].arxiv_id}`,
    );
  });

  it("shows the arXiv chat header and the corpus availability label", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    render(<SourcesPage />, { wrapper: AllProviders });

    await screen.findByText(sampleCorpus.papers[0].title);

    expect(screen.getByText("arXiv chat")).toBeInTheDocument();
    expect(screen.getByText("retrieval-grounded reading")).toBeInTheDocument();
    expect(
      screen.getByText("Papers currently available in the corpus"),
    ).toBeInTheDocument();
  });

  it("shows a loading state while the corpus is being fetched", () => {
    vi.spyOn(api, "fetchCorpus").mockReturnValue(
      new Promise<CorpusResponse>(() => {}),
    );
    render(<SourcesPage />, { wrapper: AllProviders });

    expect(screen.getByText(/loading papers/i)).toBeInTheDocument();
  });

  it("shows an error state when the corpus fetch fails", async () => {
    vi.spyOn(api, "fetchCorpus").mockRejectedValue(new Error("boom"));
    render(<SourcesPage />, { wrapper: AllProviders });

    await waitFor(() => {
      expect(screen.getByText(/couldn't load papers/i)).toBeInTheDocument();
    });
  });

  it("renders only the indexed papers, hiding not-yet-indexed ones", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    render(<SourcesPage />, { wrapper: AllProviders });

    // sampleCorpus[0] is indexed: true, sampleCorpus[1] is indexed: false.
    expect(await screen.findByText(sampleCorpus.papers[0].title)).toBeInTheDocument();
    expect(
      screen.queryByText(sampleCorpus.papers[1].title),
    ).not.toBeInTheDocument();
  });

  it('shows "No papers ingested yet." when no papers are indexed', async () => {
    const noneIndexed: CorpusResponse = {
      papers: sampleCorpus.papers.map((paper) => {
        return { ...paper, indexed: false };
      }),
    };
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(noneIndexed);
    render(<SourcesPage />, { wrapper: AllProviders });

    await waitFor(() => {
      expect(screen.getByText("No papers ingested yet.")).toBeInTheDocument();
    });
  });
});
