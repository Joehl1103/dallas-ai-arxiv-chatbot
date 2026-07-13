// frontend/src/components/chat-page/chat-page.test.tsx
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import ChatPage from "./index";
import * as useChatModule from "@/hooks/use-chat";

// Renders are wrapped in MemoryRouter because the page's header nav uses
// NavLink, which needs a router context.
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
      draft: "",
      setDraft: vi.fn(),
      stop: vi.fn(),
    });

    render(<ChatPage />, { wrapper: MemoryRouter });

    expect(screen.getByText("hello")).toBeInTheDocument();
    expect(screen.getByText("hi there")).toBeInTheDocument();
  });

  it("calls sendMessage with the typed text on submit", async () => {
    const sendMessage = vi.fn();
    // draft/setDraft are backed by a real useState here (not a plain
    // vi.fn()) so typing into the controlled textarea actually round-trips
    // through a render, the same way useChat's real draft state would.
    vi.mocked(useChatModule.useChat).mockImplementation(() => {
      const [draft, setDraft] = useState("");
      return {
        messages: [],
        isSending: false,
        sendMessage: sendMessage,
        retryLast: vi.fn(),
        draft: draft,
        setDraft: setDraft,
        stop: vi.fn(),
      };
    });

    render(<ChatPage />, { wrapper: MemoryRouter });
    const input = screen.getByRole("textbox");
    await userEvent.type(input, "what is RAG?");
    await userEvent.keyboard("{Enter}");

    expect(sendMessage).toHaveBeenCalledWith("what is RAG?");
  });

  it("renders the sources beneath an assistant answer", () => {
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
      draft: "",
      setDraft: vi.fn(),
      stop: vi.fn(),
    });

    render(<ChatPage />, { wrapper: MemoryRouter });

    // The source title, section, and snippet all appear in the UI. The
    // citation line renders "[1] title · section" as sibling text nodes, so
    // substring matchers are used rather than exact-string matches.
    expect(screen.getByText(/Dense Passage Retrieval/)).toBeInTheDocument();
    expect(screen.getByText(/Method/)).toBeInTheDocument();
    expect(
      screen.getByText(/We encode passages with a dense encoder/),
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
      draft: "",
      setDraft: vi.fn(),
      stop: vi.fn(),
    });

    render(<ChatPage />, { wrapper: MemoryRouter });

    // The indicator is a status region so screen readers announce the wait.
    expect(
      screen.getByRole("status", { name: /assistant is typing/i }),
    ).toBeInTheDocument();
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
      draft: "",
      setDraft: vi.fn(),
      stop: vi.fn(),
    });

    render(<ChatPage />, { wrapper: MemoryRouter });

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
      draft: "",
      setDraft: vi.fn(),
      stop: vi.fn(),
    });

    render(<ChatPage />, { wrapper: MemoryRouter });
    const retryButton = screen.getByRole("button", { name: /retry/i });
    await userEvent.click(retryButton);

    expect(retryLast).toHaveBeenCalledOnce();
  });

  // #50: while a send is in flight, the composer's send arrow becomes a
  // stop button wired to chat.stop().
  it("wires the composer's stop button to chat.stop() while sending", async () => {
    const stop = vi.fn();
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "what is DPR?", status: "done" },
        { id: "2", role: "assistant", content: "", status: "pending" },
      ],
      isSending: true,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
      draft: "what is DPR?",
      setDraft: vi.fn(),
      stop: stop,
    });

    render(<ChatPage />, { wrapper: MemoryRouter });
    await userEvent.click(screen.getByRole("button", { name: /stop/i }));

    expect(stop).toHaveBeenCalledOnce();
  });
});
