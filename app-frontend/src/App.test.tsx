// frontend/src/App.test.tsx
//
// Locks the route table: "/" renders the chat view, "/ingest" the ingest
// view, and unknown paths fall back to chat.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import App from "./App";
import * as useChatModule from "@/hooks/use-chat";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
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
      draft: "",
      setDraft: vi.fn(),
      stop: vi.fn(),
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the chat page at /", () => {
    renderAt("/");
    expect(screen.getByText("How can I help you today?")).toBeInTheDocument();
  });

  it("renders the ingest page at /ingest", () => {
    renderAt("/ingest");
    expect(
      screen.getByRole("button", { name: /ingest papers/i }),
    ).toBeInTheDocument();
  });

  it("redirects unknown paths to the chat page", () => {
    renderAt("/no-such-page");
    expect(screen.getByText("How can I help you today?")).toBeInTheDocument();
  });
});
