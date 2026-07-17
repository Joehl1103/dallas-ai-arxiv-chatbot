// corpus-persistence.e2e.test.tsx
//
// Frontend end-to-end test for the reported bug (issue #86 follow-up):
// "Very inconsistent behavior between the Sources page ingestion and the chat
// [sidebar]. Ingestion causes the corpus to appear in the source page, also in
// the chat sidebar, but the two don't persist."
//
// This drives the REAL app: the real App route table inside a MemoryRouter, so
// navigating /sources -> /chat genuinely unmounts one page and mounts the
// other, and each page's own useCorpus() instance really re-fetches on mount.
// The only fakes are the two API calls (fetchCorpus + ingestApi), backed by a
// STATEFUL store that mirrors the real server: ingestApi flips the paper to
// indexed:true, and every later fetchCorpus reflects that — exactly like the
// agent-service round-trip (see agent-service/tests/test_corpus_ingest_
// persistence.py, which proves the server contract is sound).
//
// The point: a bug where one UI surface ingests but the other never reflects it
// (or where a remount/reload drops it) shows up HERE, at the browser layer,
// because there is no shared frontend cache between the two routes.

import { StrictMode } from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, within, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import App from "@/App";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/toast";
import { CorpusProvider } from "@/hooks/corpus-provider";
import * as api from "@/lib/api";
import type { CorpusResponse, IngestResponse } from "@/lib/types";

// The one seed paper this test ingests. It starts un-indexed (mirroring a fresh
// corpus) and ingestion must flip it to indexed across BOTH UI surfaces.
const SEED_ID = "2004.04906";
const SEED_TITLE = "Dense Passage Retrieval for Open-Domain Question Answering";

// --- Stateful API mock: the crux of the test --------------------------------
//
// A tiny in-memory corpus store that behaves like the real server: fetchCorpus
// reads current state, ingestApi mutates it (flips indexed -> true). Reset
// before each test so cases don't leak into each other.

let corpusState: CorpusResponse;

function buildInitialCorpus(): CorpusResponse {
  return {
    papers: [
      {
        arxiv_id: SEED_ID,
        title: SEED_TITLE,
        abstract: "Open-domain QA relies on efficient passage retrieval.",
        authors: ["Vladimir Karpukhin"],
        published: "2020-04-10T17:59:15Z",
        // Starts NOT indexed — nothing has been ingested yet.
        indexed: false,
      },
    ],
  };
}

// Mark the seed paper indexed in the shared store, the way a real ingest would.
function markSeedIndexed(): void {
  const updatedPapers = corpusState.papers.map((paper) => {
    if (paper.arxiv_id === SEED_ID) {
      return { ...paper, indexed: true };
    }
    return paper;
  });
  corpusState = { papers: updatedPapers };
}

beforeEach(() => {
  corpusState = buildInitialCorpus();

  // fetchCorpus returns a fresh copy of current state after a real (tiny)
  // async delay, and HONORS the AbortSignal — exactly like a real network
  // fetch. The delay + abort matter: StrictMode double-mount (and real
  // navigation) aborts the first in-flight request, and an instant mock would
  // paper over the resulting race. A mock that rejects with AbortError on
  // abort, after a delay, reproduces what the dev browser actually does.
  vi.spyOn(api, "fetchCorpus").mockImplementation((signal) => {
    return new Promise<CorpusResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        resolve({ papers: corpusState.papers.map((paper) => ({ ...paper })) });
      }, 10);
      if (signal) {
        signal.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        });
      }
    });
  });

  // ingestApi mutates the shared store (like the server writing to Qdrant),
  // then returns a summary shaped like the real IngestResponse.
  vi.spyOn(api, "ingestApi").mockImplementation(async () => {
    markSeedIndexed();
    const result: IngestResponse = {
      requested: [SEED_ID],
      indexed: [SEED_ID],
      skipped_already_indexed: [],
      papers_loaded: 1,
      total_sections: 8,
      total_chunks: 42,
      vector_size: 768,
    };
    return result;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// Render the whole app at a given start route, with the same providers main.tsx
// uses. MemoryRouter lets the test navigate between real routes.
// Wrapped in <StrictMode> to match main.tsx exactly — StrictMode double-mounts
// every component in dev, which runs each effect's cleanup between the two
// mounts. Any effect that aborts an in-flight fetch on unmount (useCorpus does)
// is exercised the same way the real dev app exercises it. Omitting StrictMode
// here would hide exactly the bug the user hit in the browser.
function renderAppAt(initialPath: string) {
  return render(
    <StrictMode>
      <MemoryRouter initialEntries={[initialPath]}>
        <ThemeProvider>
          <ToastProvider>
            <CorpusProvider>
              <App />
            </CorpusProvider>
          </ToastProvider>
        </ThemeProvider>
      </MemoryRouter>
    </StrictMode>,
  );
}

// Navigate via the real AppNav menu (hamburger -> menu item), so the test
// exercises the same navigation path a user takes.
async function navigateViaMenu(
  user: ReturnType<typeof userEvent.setup>,
  itemName: RegExp,
) {
  await user.click(screen.getByRole("button", { name: /menu/i }));
  const menu = await screen.findByRole("menu", { name: /main/i });
  await user.click(within(menu).getByRole("menuitem", { name: itemName }));
}

describe("corpus persistence across Sources page and chat sidebar", () => {
  it("ingesting on the Sources page makes the paper appear there", async () => {
    const user = userEvent.setup();
    renderAppAt("/sources");

    // Before ingest: the Sources page shows the empty state (paper starts
    // un-indexed and the page filters to indexed:true only).
    expect(
      await screen.findByText("No papers ingested yet."),
    ).toBeInTheDocument();

    // Ingest.
    await user.click(screen.getByRole("button", { name: /ingest corpus/i }));

    // After ingest: the paper now shows on the Sources page.
    expect(await screen.findByText(SEED_TITLE)).toBeInTheDocument();
  });

  it("a paper ingested on the Sources page also appears in the chat sidebar after navigating there", async () => {
    const user = userEvent.setup();
    renderAppAt("/sources");

    // Ingest on the Sources page and confirm it landed.
    await screen.findByText("No papers ingested yet.");
    await user.click(screen.getByRole("button", { name: /ingest corpus/i }));
    await screen.findByText(SEED_TITLE);

    // Navigate to the chat page via the real menu.
    await navigateViaMenu(user, /chat/i);

    // The chat reference sidebar must reflect the ingested paper — it reads the
    // same GET /corpus, and on mount re-fetches the (now-updated) state.
    expect(await screen.findByText(SEED_TITLE)).toBeInTheDocument();
    // Its status dot should be the "indexed" one.
    expect(await screen.findByLabelText("indexed")).toBeInTheDocument();
  });

  it("the ingested paper persists when navigating Sources -> chat -> back to Sources", async () => {
    const user = userEvent.setup();
    renderAppAt("/sources");

    // Ingest.
    await screen.findByText("No papers ingested yet.");
    await user.click(screen.getByRole("button", { name: /ingest corpus/i }));
    await screen.findByText(SEED_TITLE);

    // Sources -> Chat: still present.
    await navigateViaMenu(user, /chat/i);
    expect(await screen.findByText(SEED_TITLE)).toBeInTheDocument();

    // Chat -> back to Sources: still present (a fresh mount + fetch must still
    // reflect the ingested state — this is the "persist" clause).
    await navigateViaMenu(user, /sources/i);
    expect(await screen.findByText(SEED_TITLE)).toBeInTheDocument();
    // And NOT the empty state.
    expect(
      screen.queryByText("No papers ingested yet."),
    ).not.toBeInTheDocument();
  });

  it("the chat sidebar reflects the ingested paper on a fresh load of the chat page (simulating reload)", async () => {
    const user = userEvent.setup();

    // Ingest on the Sources page.
    renderAppAt("/sources");
    await screen.findByText("No papers ingested yet.");
    await user.click(screen.getByRole("button", { name: /ingest corpus/i }));
    await screen.findByText(SEED_TITLE);

    // Simulate a full reload landing directly on /chat: unmount everything,
    // then mount the app fresh at /chat. The server state (corpusState) is what
    // survives a reload, so the sidebar must show the paper from a cold start.
    cleanup();
    renderAppAt("/chat");

    expect(await screen.findByText(SEED_TITLE)).toBeInTheDocument();
    expect(await screen.findByLabelText("indexed")).toBeInTheDocument();
  });
});
