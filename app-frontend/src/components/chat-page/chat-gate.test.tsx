// chat-gate.test.tsx — behavioral spec for the /chat route guard (issue #97).
//
// ChatGate couples routing to corpus state: an empty-corpus user never sees
// the chat UI. While useCorpus is still loading it shows a neutral loading
// state (no chat chrome, no premature redirect); once resolved it either
// renders the chat page (>=1 indexed paper) or redirects to /sources.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router";
import ChatGate from "./chat-gate";
import * as api from "@/lib/api";
import * as useChatModule from "@/hooks/use-chat";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/toast";
import { CorpusProvider } from "@/hooks/corpus-provider";
import type { CorpusResponse } from "@/lib/types";

// One indexed paper — a populated corpus that should unlock chat.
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

// A seed-only corpus: known to the API but nothing indexed yet → chat locked.
const emptyCorpus: CorpusResponse = {
  papers: [
    {
      arxiv_id: "2002.08909",
      title: "REALM",
      abstract: "",
      authors: [],
      published: "",
      indexed: false,
    },
  ],
};

// Render ChatGate at /chat with a sibling /sources route, so a redirect to
// /sources is observable by the marker text that route renders.
// ChatPage (rendered when the gate unlocks) contains AppNav → ThemeToggle
// (useTheme) and AppNav's locked-chat toast (useToast); wrap in both providers
// so those contexts resolve.
function renderGate() {
  return render(
    <MemoryRouter initialEntries={["/chat"]}>
      <ThemeProvider>
        <ToastProvider>
          <CorpusProvider>
            <Routes>
              <Route path="/chat" element={<ChatGate />} />
              <Route path="/sources" element={<div>SOURCES ROUTE</div>} />
            </Routes>
          </CorpusProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("ChatGate", () => {
  beforeEach(() => {
    // ChatPage (rendered when unlocked) consumes useChat; stub it so no
    // network is involved when the gate lets chat through.
    vi.spyOn(useChatModule, "useChat").mockReturnValue({
      messages: [],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a loading state (no chat, no redirect) while the corpus loads", () => {
    // A never-settling fetch keeps useCorpus in its loading state.
    vi.spyOn(api, "fetchCorpus").mockReturnValue(
      new Promise<CorpusResponse>(() => {}),
    );

    renderGate();

    // The loading affordance is present…
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    // …and neither the chat UI nor the /sources redirect has happened yet.
    expect(screen.queryByText("How can I help you today?")).toBeNull();
    expect(screen.queryByText("SOURCES ROUTE")).toBeNull();
  });

  it("renders the chat page once the corpus has an indexed paper", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(populatedCorpus);

    renderGate();

    expect(
      await screen.findByText("How can I help you today?"),
    ).toBeInTheDocument();
    expect(screen.queryByText("SOURCES ROUTE")).toBeNull();
  });

  it("redirects to /sources when the corpus has no indexed papers", async () => {
    vi.spyOn(api, "fetchCorpus").mockResolvedValue(emptyCorpus);

    renderGate();

    await waitFor(() => {
      expect(screen.getByText("SOURCES ROUTE")).toBeInTheDocument();
    });
    // The chat UI never rendered.
    expect(screen.queryByText("How can I help you today?")).toBeNull();
  });
});
