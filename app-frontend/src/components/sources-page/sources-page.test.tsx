// frontend/src/components/sources-page/sources-page.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import SourcesPage, { CORPUS_PAPERS } from "./index";
import { ThemeProvider } from "@/theme";
import type { ReactNode } from "react";

function AllProviders({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <ThemeProvider>{children}</ThemeProvider>
    </MemoryRouter>
  );
}

describe("SourcesPage", () => {
  it("renders the corpus paper titles and arXiv IDs", () => {
    render(<SourcesPage />, { wrapper: AllProviders });

    for (const paper of CORPUS_PAPERS) {
      expect(screen.getByText(paper.title)).toBeInTheDocument();
      expect(screen.getByText(`arXiv:${paper.arxivId}`)).toBeInTheDocument();
    }
  });

  it("links out to arXiv and ar5iv for each paper", () => {
    render(<SourcesPage />, { wrapper: AllProviders });

    const arxivLinks = screen.getAllByRole("link", {
      name: /^View .+ on arXiv$/,
    });
    const ar5ivLinks = screen.getAllByRole("link", {
      name: /^View .+ on ar5iv$/,
    });
    expect(arxivLinks.length).toBe(CORPUS_PAPERS.length);
    expect(ar5ivLinks.length).toBe(CORPUS_PAPERS.length);

    expect(arxivLinks[0]).toHaveAttribute(
      "href",
      `https://arxiv.org/abs/${CORPUS_PAPERS[0].arxivId}`,
    );
  });

  it("shows the arXiv chat header and the corpus availability label", () => {
    render(<SourcesPage />, { wrapper: AllProviders });

    expect(screen.getByText("arXiv chat")).toBeInTheDocument();
    expect(screen.getByText("retrieval-grounded reading")).toBeInTheDocument();
    expect(
      screen.getByText("Papers currently available in the corpus"),
    ).toBeInTheDocument();
  });
});