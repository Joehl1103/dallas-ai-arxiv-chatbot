// frontend/src/App.test.tsx
//
// Locks the route table: "/" renders the home landing page, "/chat" the
// chat view, "/sources" the sources view, and unknown paths fall back to
// home (the conventional landing behavior for an unmatched path).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import App from "./App";
import * as useChatModule from "@/hooks/use-chat";
import * as api from "@/lib/api";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/toast";
import { CorpusProvider } from "@/hooks/corpus-provider";

// App's header renders ThemeToggle (needs ThemeProvider) and AppNav's locked
// Chat item fires toasts via useToast (needs ToastProvider), so the route
// table tests provide both in addition to the router context.
function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <ToastProvider>
          <CorpusProvider>
            <App />
          </CorpusProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("App routes", () => {
  beforeEach(() => {
    // ChatPage consumes useChat; stub it so no network is involved.
    vi.spyOn(useChatModule, "useChat").mockReturnValue({
      messages: [],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });
    // Both the reference sidebar (chat) and the sources page consume
    // useCorpus, which calls fetchCorpus; stub it so no network is involved.
    vi.spyOn(api, "fetchCorpus").mockResolvedValue({ papers: [] });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the home page at /", () => {
    renderAt("/");
    expect(
      screen.getByRole("heading", {
        name: /ask your arxiv papers, get answers that cite their sources\./i,
      }),
    ).toBeInTheDocument();
  });

  it("renders the chat page at /chat when the corpus has an indexed paper", async () => {
    // /chat is now gated by ChatGate (issue #97): it renders the chat UI only
    // when at least one paper is indexed, otherwise it redirects to /sources.
    // Seed one indexed paper so the gate lets chat through.
    vi.spyOn(api, "fetchCorpus").mockResolvedValue({
      papers: [
        {
          arxiv_id: "2004.04906",
          title: "Dense Passage Retrieval for Open-Domain Question Answering",
          abstract: "",
          authors: [],
          published: "",
          indexed: true,
        },
      ],
    });
    renderAt("/chat");
    expect(
      await screen.findByText("How can I help you today?"),
    ).toBeInTheDocument();
  });

  it("redirects /chat to /sources when the corpus is empty", async () => {
    // Default beforeEach mock returns an empty corpus, so the gate redirects.
    // "No papers ingested yet." is the Sources page's empty-state marker.
    renderAt("/chat");
    expect(
      await screen.findByText("No papers ingested yet."),
    ).toBeInTheDocument();
    expect(screen.queryByText("How can I help you today?")).toBeNull();
  });

  it("renders the sources page at /sources", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue({
      papers: [
        {
          arxiv_id: "2004.04906",
          title: "Dense Passage Retrieval for Open-Domain Question Answering",
          abstract: "",
          authors: [],
          published: "",
          indexed: true,
        },
      ],
    });
    renderAt("/sources");
    expect(
      await screen.findByText("Papers currently available in the corpus"),
    ).toBeInTheDocument();
  });
  it("redirects unknown paths to the home page", () => {
    renderAt("/no-such-page");
    expect(
      screen.getByRole("heading", {
        name: /ask your arxiv papers, get answers that cite their sources\./i,
      }),
    ).toBeInTheDocument();
  });
});
