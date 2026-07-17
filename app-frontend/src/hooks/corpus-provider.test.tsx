// corpus-provider.test.tsx — spec for the shared corpus context (issue #97).
//
// Before this, every consumer (AppNav, ChatGate, SourcesPage) called
// useCorpus() independently, so each held its own copy of the corpus and its
// own fetch. That meant ingesting on one surface never updated another until
// it remounted. CorpusProvider fixes that: it calls useCorpus ONCE and shares
// the result, so a single fetch backs the whole tree and a refetch anywhere
// updates everyone.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { CorpusProvider, useCorpusContext } from "./corpus-provider";
import * as api from "@/lib/api";
import type { CorpusResponse } from "@/lib/types";

const populatedCorpus: CorpusResponse = {
  papers: [
    {
      arxiv_id: "2004.04906",
      title: "Dense Passage Retrieval",
      abstract: "",
      authors: [],
      published: "",
      indexed: true,
    },
  ],
};

// A consumer that renders hasCorpus so tests can read the shared value.
function CorpusReadout({ label }: { label: string }) {
  const { hasCorpus, isLoading } = useCorpusContext();
  return (
    <div>
      {label}: {isLoading ? "loading" : hasCorpus ? "has" : "empty"}
    </div>
  );
}

describe("CorpusProvider / useCorpusContext", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches the corpus once no matter how many consumers read it", async () => {
    const fetchSpy = vi
      .spyOn(api, "fetchCorpus")
      .mockResolvedValue(populatedCorpus);

    render(
      <CorpusProvider>
        <CorpusReadout label="a" />
        <CorpusReadout label="b" />
        <CorpusReadout label="c" />
      </CorpusProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("a: has")).toBeInTheDocument();
    });
    // Three consumers, but the provider owns the single fetch.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("shares one hasCorpus value across all consumers", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(populatedCorpus);

    render(
      <CorpusProvider>
        <CorpusReadout label="a" />
        <CorpusReadout label="b" />
      </CorpusProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("a: has")).toBeInTheDocument();
    });
    expect(screen.getByText("b: has")).toBeInTheDocument();
  });

  it("throws if useCorpusContext is used outside a CorpusProvider", () => {
    function Bare() {
      useCorpusContext();
      return null;
    }
    expect(() => render(<Bare />)).toThrow(/CorpusProvider/);
  });
});
