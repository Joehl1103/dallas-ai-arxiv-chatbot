// sources-page/ingest-button.test.tsx
//
// IngestButton triggers ingestion of the default seed set via ingestApi,
// then calls onIngested (wired by the page to useCorpus().refetch) so the
// Sources list re-populates. Its own pending/error state stays local so the
// page component stays simple.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import IngestButton from "./ingest-button";
import * as api from "@/lib/api";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("IngestButton", () => {
  it("calls ingestApi with an empty request on click", async () => {
    vi.spyOn(api, "ingestApi").mockResolvedValue({
      requested: [],
      indexed: [],
      skipped_already_indexed: [],
      papers_loaded: 0,
      total_sections: 0,
      total_chunks: 0,
      vector_size: 0,
    });
    render(<IngestButton onIngested={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /ingest corpus/i }));

    expect(api.ingestApi).toHaveBeenCalledWith({}, expect.any(AbortSignal));
  });

  it("shows an in-progress label and disables the button while ingesting", async () => {
    // A promise that never settles keeps the button in the pending state so
    // the test can inspect it before ingestApi resolves.
    vi.spyOn(api, "ingestApi").mockReturnValue(new Promise(() => {}));
    render(<IngestButton onIngested={vi.fn()} />);

    const button = screen.getByRole("button", { name: /ingest corpus/i });
    await userEvent.click(button);

    const pendingButton = await screen.findByRole("button", {
      name: /ingesting/i,
    });
    expect(pendingButton).toBeDisabled();
  });

  it("calls onIngested after a successful ingest", async () => {
    vi.spyOn(api, "ingestApi").mockResolvedValue({
      requested: [],
      indexed: ["2004.04906"],
      skipped_already_indexed: [],
      papers_loaded: 1,
      total_sections: 3,
      total_chunks: 10,
      vector_size: 768,
    });
    const onIngested = vi.fn();
    render(<IngestButton onIngested={onIngested} />);

    await userEvent.click(screen.getByRole("button", { name: /ingest corpus/i }));

    await waitFor(() => {
      expect(onIngested).toHaveBeenCalledOnce();
    });
  });

  it("shows an inline error message when ingestApi fails, and re-enables the button", async () => {
    vi.spyOn(api, "ingestApi").mockRejectedValue(new Error("Failed to fetch"));
    render(<IngestButton onIngested={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /ingest corpus/i }));

    const errorMessage = await screen.findByText(/failed to fetch/i);
    expect(errorMessage).toBeInTheDocument();

    const button = screen.getByRole("button", { name: /ingest corpus/i });
    expect(button).not.toBeDisabled();
  });
});
