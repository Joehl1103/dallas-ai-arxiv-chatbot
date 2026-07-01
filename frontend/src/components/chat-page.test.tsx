// frontend/src/components/chat-page.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ChatPage from "./chat-page";
import * as useChatModule from "@/hooks/use-chat";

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

    render(<ChatPage />);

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

    render(<ChatPage />);
    const input = screen.getByRole("textbox");
    await userEvent.type(input, "what is RAG?");
    await userEvent.keyboard("{Enter}");

    expect(sendMessage).toHaveBeenCalledWith("what is RAG?");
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

    render(<ChatPage />);
    const retryButton = screen.getByRole("button", { name: /retry/i });
    await userEvent.click(retryButton);

    expect(retryLast).toHaveBeenCalledOnce();
  });
});
