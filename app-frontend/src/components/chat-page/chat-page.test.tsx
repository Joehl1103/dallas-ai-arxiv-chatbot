// frontend/src/components/chat-page/chat-page.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import ChatPage from "./index";
import * as useChatModule from "@/hooks/use-chat";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/toast";
import { CorpusProvider } from "@/hooks/corpus-provider";
import type { ReactNode } from "react";

// Renders are wrapped in MemoryRouter (the header nav uses NavLink, which
// needs a router context) and ThemeProvider (the header's ThemeToggle needs
// the theme context).
function AllProviders({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <ThemeProvider>
        <ToastProvider>
          <CorpusProvider>{children}</CorpusProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe("ChatPage", () => {
  beforeEach(() => {
    vi.spyOn(useChatModule, "useChat");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders existing messages", () => {
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "hello", status: "done" },
        { id: "2", role: "assistant", content: "hi there", status: "done" },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });

    render(<ChatPage />, { wrapper: AllProviders });

    expect(screen.getByText("hello")).toBeInTheDocument();
    expect(screen.getByText("hi there")).toBeInTheDocument();
  });

  it("calls sendMessage with the typed text on submit", async () => {
    const sendMessage = vi.fn();
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [],
      isSending: false,
      sendMessage: sendMessage,
      retryLast: vi.fn(),
    });

    render(<ChatPage />, { wrapper: AllProviders });
    const input = screen.getByRole("textbox");
    await userEvent.type(input, "what is RAG?");
    await userEvent.keyboard("{Enter}");

    expect(sendMessage).toHaveBeenCalledWith("what is RAG?");
  });

  it("opens the docked source panel from an inline citation chip", async () => {
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "what is DPR?", status: "done" },
        {
          id: "2",
          role: "assistant",
          content: "DPR uses dense embeddings. [1]",
          status: "done",
          sources: [
            {
              n: 1,
              title: "Dense Passage Retrieval",
              section: "Method",
              text: "We encode passages with a dense encoder.",
            },
          ],
        },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });

    render(<ChatPage />, { wrapper: AllProviders });

    // The retrieved chunk lives in the docked panel, which is closed until a
    // citation chip (or source row) is clicked.
    expect(
      screen.queryByText(/We encode passages with a dense encoder/),
    ).not.toBeInTheDocument();

    // The inline [1] renders as a clickable chip; clicking it opens the panel.
    await userEvent.click(
      screen.getByRole("button", { name: /open source 1/i }),
    );

    expect(
      screen.getByText("We encode passages with a dense encoder."),
    ).toBeInTheDocument();
  });

  it("opens the docked source panel from a collapsed Sources row", async () => {
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "what is DPR?", status: "done" },
        {
          id: "2",
          role: "assistant",
          content: "DPR uses dense embeddings. [1]",
          status: "done",
          sources: [
            {
              n: 1,
              title: "Dense Passage Retrieval",
              section: "Method",
              text: "We encode passages with a dense encoder.",
            },
          ],
        },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });

    render(<ChatPage />, { wrapper: AllProviders });

    // Sources start collapsed, so the row's title is not visible yet.
    expect(
      screen.queryByText("Dense Passage Retrieval"),
    ).not.toBeInTheDocument();

    // Expand the Sources section, then click the source row. The toggle's
    // accessible name is "Sources <count> Show" — matching "Sources … Show"
    // avoids colliding with the sidebar's separate "View sources" button.
    await userEvent.click(
      screen.getByRole("button", { name: /sources.*show/i }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Dense Passage Retrieval/ }),
    );

    expect(
      screen.getByText("We encode passages with a dense encoder."),
    ).toBeInTheDocument();
  });

  it("shows the animated typing indicator on a pending assistant message", () => {
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "hello", status: "done" },
        { id: "2", role: "assistant", content: "", status: "pending" },
      ],
      isSending: true,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });

    render(<ChatPage />, { wrapper: AllProviders });

    // The indicator is a status region so screen readers announce the wait;
    // its name comes from the visible phase label (no static aria-label).
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/retrieval agent.*searching qdrant/i);
  });

  it("hides the typing indicator once the assistant message is done", () => {
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "hello", status: "done" },
        { id: "2", role: "assistant", content: "hi there", status: "done" },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });

    render(<ChatPage />, { wrapper: AllProviders });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows a Retry button on an errored assistant message", async () => {
    const retryLast = vi.fn();
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "hello", status: "done" },
        { id: "2", role: "assistant", content: "", status: "error" },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: retryLast,
    });

    render(<ChatPage />, { wrapper: AllProviders });
    const retryButton = screen.getByRole("button", { name: /retry/i });
    await userEvent.click(retryButton);

    expect(retryLast).toHaveBeenCalledOnce();
  });

  it("shows the specific errorMessage on an errored assistant message, not the generic fallback", () => {
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "hello", status: "done" },
        {
          id: "2",
          role: "assistant",
          content: "",
          status: "error",
          errorMessage:
            "No papers are ingested yet. Ingest the corpus on the Sources page before asking questions.",
        },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });

    render(<ChatPage />, { wrapper: AllProviders });

    expect(
      screen.getByText(
        "No papers are ingested yet. Ingest the corpus on the Sources page before asking questions.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong.")).not.toBeInTheDocument();
  });

  it("falls back to the generic error message when errorMessage is absent", () => {
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "hello", status: "done" },
        { id: "2", role: "assistant", content: "", status: "error" },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });

    render(<ChatPage />, { wrapper: AllProviders });

    expect(screen.getByText("Something went wrong.")).toBeInTheDocument();
  });
});
