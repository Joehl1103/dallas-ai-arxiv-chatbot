// chat-page/composer.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Composer from "./composer";

// Composer is now a controlled component for its draft text (#50) — the
// draft lives in useChat so stop() can restore it — so every render passes
// `draft` + `onDraftChange` explicitly instead of Composer owning its own
// useState.
function renderComposer(
  overrides: Partial<React.ComponentProps<typeof Composer>> = {},
) {
  const props: React.ComponentProps<typeof Composer> = {
    draft: "",
    onDraftChange: vi.fn(),
    onSend: vi.fn(),
    onStop: vi.fn(),
    isSending: false,
    ...overrides,
  };
  render(<Composer {...props} />);
  return props;
}

describe("Composer", () => {
  it("shows the send arrow (not the stop button) while idle", () => {
    renderComposer({ isSending: false });

    expect(
      screen.getByRole("button", { name: /send message/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /stop/i }),
    ).not.toBeInTheDocument();
  });

  it("toggles to a stop button while a send is in flight", () => {
    renderComposer({ isSending: true, draft: "what is DPR?" });

    expect(
      screen.getByRole("button", { name: /stop/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /send message/i }),
    ).not.toBeInTheDocument();
  });

  it("calls onStop (not onSend) when the stop button is clicked", async () => {
    const props = renderComposer({ isSending: true, draft: "what is DPR?" });

    await userEvent.click(screen.getByRole("button", { name: /stop/i }));

    expect(props.onStop).toHaveBeenCalledOnce();
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("renders the controlled draft value in the textarea", () => {
    renderComposer({ draft: "what is DPR?" });

    expect(screen.getByRole("textbox")).toHaveValue("what is DPR?");
  });

  it("calls onDraftChange as the user types", async () => {
    const props = renderComposer({ draft: "" });

    await userEvent.type(screen.getByRole("textbox"), "h");

    expect(props.onDraftChange).toHaveBeenCalledWith("h");
  });

  it("submits the draft and clears it via onDraftChange on send", async () => {
    const props = renderComposer({ draft: "what is DPR?" });

    await userEvent.click(screen.getByRole("button", { name: /send message/i }));

    expect(props.onSend).toHaveBeenCalledWith("what is DPR?");
    expect(props.onDraftChange).toHaveBeenCalledWith("");
  });

  // #50/CodeRabbit: submit() previously skipped the isSending check, so
  // pressing Enter while a send was in flight fired a second onSend and
  // clobbered useChat's single in-flight AbortController/inFlightRef.
  it("does not submit on Enter while a send is already in flight", async () => {
    const props = renderComposer({
      isSending: true,
      draft: "what is DPR?",
    });

    await userEvent.type(screen.getByRole("textbox"), "{Enter}");

    expect(props.onSend).not.toHaveBeenCalled();
  });
});
