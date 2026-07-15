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
import { ThemeProvider } from "@/theme";

// App's header renders ThemeToggle, so the route table tests need
// ThemeProvider in addition to the router context.
function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <App />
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

  it("renders the chat page at /chat", () => {
    renderAt("/chat");
    expect(screen.getByText("How can I help you today?")).toBeInTheDocument();
  });

  it("renders the sources page at /sources", () => {
    renderAt("/sources");
    expect(
      screen.getByText("Papers currently available in the corpus"),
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
