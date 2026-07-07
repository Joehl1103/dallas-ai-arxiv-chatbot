// frontend/src/components/ingest-page/ingest-page.test.tsx
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import IngestPage, { HARDCODED_ARXIV_IDS } from "./index";
import * as api from "@/lib/api";
import type { IngestResponse } from "@/lib/types";

// A minimal well-formed ingest result for the success path.
const sampleResponse: IngestResponse = {
  requested: HARDCODED_ARXIV_IDS,
  indexed: ["2004.04906", "2002.08909"],
  skipped_already_indexed: ["2005.11401", "2007.01282", "2310.11511"],
  papers_loaded: 2,
  total_sections: 16,
  total_chunks: 84,
  vector_size: 768,
};

// Renders are wrapped in MemoryRouter because the page's header nav uses
// NavLink, which needs a router context.
describe("IngestPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the hardcoded arXiv IDs", () => {
    render(<IngestPage />, { wrapper: MemoryRouter });

    for (const id of HARDCODED_ARXIV_IDS) {
      expect(screen.getByText(`arXiv:${id}`)).toBeInTheDocument();
    }
  });

  it("calls ingestApi with the hardcoded IDs on click", async () => {
    const ingestSpy = vi
      .spyOn(api, "ingestApi")
      .mockResolvedValue(sampleResponse);

    render(<IngestPage />, { wrapper: MemoryRouter });
    await userEvent.click(
      screen.getByRole("button", { name: /ingest papers/i }),
    );

    expect(ingestSpy).toHaveBeenCalledOnce();
    expect(ingestSpy).toHaveBeenCalledWith({
      arxiv_ids: HARDCODED_ARXIV_IDS,
    });
  });

  it("shows the ingest summary on success", async () => {
    vi.spyOn(api, "ingestApi").mockResolvedValue(sampleResponse);

    render(<IngestPage />, { wrapper: MemoryRouter });
    await userEvent.click(
      screen.getByRole("button", { name: /ingest papers/i }),
    );

    expect(await screen.findByText("Ingest complete")).toBeInTheDocument();
    // Indexed and skipped ID lists plus the counts all appear in the summary.
    expect(
      screen.getByText(/Indexed: 2004\.04906, 2002\.08909/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Skipped \(already indexed\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/Papers loaded: 2 · Chunks: 84/),
    ).toBeInTheDocument();
  });

  it("shows the error state when the ingest call fails", async () => {
    vi.spyOn(api, "ingestApi").mockRejectedValue(
      new Error("Backend responded with status 502"),
    );

    render(<IngestPage />, { wrapper: MemoryRouter });
    await userEvent.click(
      screen.getByRole("button", { name: /ingest papers/i }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /ingest failed/i,
    );
    // The button is re-enabled so it doubles as the retry affordance.
    expect(
      screen.getByRole("button", { name: /ingest papers/i }),
    ).toBeEnabled();
  });

  it("disables the button while the ingest call is in flight", async () => {
    // A promise that never settles keeps the page in the loading state.
    vi.spyOn(api, "ingestApi").mockReturnValue(
      new Promise<IngestResponse>(() => {}),
    );

    render(<IngestPage />, { wrapper: MemoryRouter });
    await userEvent.click(
      screen.getByRole("button", { name: /ingest papers/i }),
    );

    expect(screen.getByRole("button", { name: /ingesting/i })).toBeDisabled();
  });
});
