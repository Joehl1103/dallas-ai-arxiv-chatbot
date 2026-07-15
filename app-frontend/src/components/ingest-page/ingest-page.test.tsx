// frontend/src/components/ingest-page/ingest-page.test.tsx
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import IngestPage from "./index";
import * as api from "@/lib/api";
import type { CorpusResponse, IngestResponse } from "@/lib/types";
import { ThemeProvider } from "@/theme";
import type { ReactNode } from "react";

// Renders are wrapped in MemoryRouter (the header nav uses NavLink, which
// needs a router context) and ThemeProvider (the header's ThemeToggle needs
// the theme context).
function AllProviders({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <ThemeProvider>{children}</ThemeProvider>
    </MemoryRouter>
  );
}

// The corpus the ingest page renders from — real titles now, not bare ids.
// Papers come from useCorpus (GET /api/corpus), so every ingest-page test
// stubs fetchCorpus first.
const SEED_CORPUS_IDS = [
  "2004.04906",
  "2002.08909",
  "2005.11401",
  "2007.01282",
  "2310.11511",
];

const sampleCorpus: CorpusResponse = {
  papers: SEED_CORPUS_IDS.map((id) => ({
    arxiv_id: id,
    title: `Title for ${id}`,
    abstract: `Abstract for ${id}`,
    authors: ["Test Author"],
    published: "2020-01-01T00:00:00Z",
    indexed: false,
  })),
};

// A minimal well-formed ingest result for the success path.
const sampleResponse: IngestResponse = {
  requested: SEED_CORPUS_IDS,
  indexed: ["2004.04906", "2002.08909"],
  skipped_already_indexed: ["2005.11401", "2007.01282", "2310.11511"],
  papers_loaded: 2,
  total_sections: 16,
  total_chunks: 84,
  vector_size: 768,
};

describe("IngestPage", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders each corpus paper's title", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    render(<IngestPage />, { wrapper: AllProviders });

    for (const paper of sampleCorpus.papers) {
      expect(await screen.findByText(paper.title)).toBeInTheDocument();
    }
  });

  it("calls ingestApi with the corpus ids when the dropzone is clicked", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    const ingestSpy = vi
      .spyOn(api, "ingestApi")
      .mockResolvedValue(sampleResponse);

    render(<IngestPage />, { wrapper: AllProviders });
    await screen.findByText(sampleCorpus.papers[0].title);
    await userEvent.click(
      screen.getByRole("button", { name: /ingest papers/i }),
    );

    expect(ingestSpy).toHaveBeenCalledOnce();
    expect(ingestSpy).toHaveBeenCalledWith({
      arxiv_ids: SEED_CORPUS_IDS,
    });
  });

  it("shows the ingest summary on success", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    vi.spyOn(api, "ingestApi").mockResolvedValue(sampleResponse);

    render(<IngestPage />, { wrapper: AllProviders });
    await screen.findByText(sampleCorpus.papers[0].title);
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

  it("shows a success toast that auto-dismisses after ingest completes", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    vi.spyOn(api, "ingestApi").mockResolvedValue(sampleResponse);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(<IngestPage />, { wrapper: AllProviders });
    await screen.findByText(sampleCorpus.papers[0].title);
    // shouldAdvanceTime lets real time (and thus the mocked-promise
    // microtasks) keep progressing while we still control the clock, so the
    // click/toast flow resolves without deadlocking.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await user.click(screen.getByRole("button", { name: /ingest papers/i }));

    // The toast appears once the ingest promise resolves...
    expect(await screen.findByText("Ingested 5 papers")).toBeInTheDocument();

    // ...and disappears again once the auto-dismiss delay elapses. Advance
    // past the 2200ms delay (not exactly onto it): landing exactly on the
    // boundary let the assertion race the dismiss callback, which is what
    // made this test flake in CI.
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    await waitFor(() => {
      expect(screen.queryByText("Ingested 5 papers")).not.toBeInTheDocument();
    });
  });

  it("marks indexed papers as 'ingested' and skipped ones as 'already indexed'", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    vi.spyOn(api, "ingestApi").mockResolvedValue(sampleResponse);

    render(<IngestPage />, { wrapper: AllProviders });
    await screen.findByText(sampleCorpus.papers[0].title);
    await userEvent.click(
      screen.getByRole("button", { name: /ingest papers/i }),
    );

    await screen.findByText("Ingest complete");

    // Two papers were newly indexed by this call...
    expect(screen.getAllByText(/ingested/i).length).toBeGreaterThanOrEqual(2);
    // ...and three were already indexed.
    expect(
      screen.getAllByText(/already indexed/i).length,
    ).toBeGreaterThanOrEqual(3);
  });

  it("shows the error state when the ingest call fails", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    vi.spyOn(api, "ingestApi").mockRejectedValue(
      new Error("Backend responded with status 502"),
    );

    render(<IngestPage />, { wrapper: AllProviders });
    await screen.findByText(sampleCorpus.papers[0].title);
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

  it("shows a 'queued' status on every paper while the ingest call is in flight", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(sampleCorpus);
    // A promise that never settles keeps the page in the loading state.
    vi.spyOn(api, "ingestApi").mockReturnValue(
      new Promise<IngestResponse>(() => {}),
    );

    render(<IngestPage />, { wrapper: AllProviders });
    await screen.findByText(sampleCorpus.papers[0].title);
    await userEvent.click(
      screen.getByRole("button", { name: /ingest papers/i }),
    );

    expect(screen.getByRole("button", { name: /ingesting/i })).toBeDisabled();
    expect(screen.getAllByText(/queued/i).length).toBe(
      sampleCorpus.papers.length,
    );
  });

  it("shows a loading state while the corpus is being fetched", () => {
    vi.spyOn(api, "fetchCorpus").mockReturnValue(
      new Promise<CorpusResponse>(() => {}),
    );

    render(<IngestPage />, { wrapper: AllProviders });

    expect(screen.getByText(/loading papers/i)).toBeInTheDocument();
  });
});
