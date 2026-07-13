// typing-indicator.test.tsx
//
// The pending-state indicator now shows a shimmering status line ("Retrieval
// agent · searching Qdrant" → "QA agent · synthesizing") instead of three
// dots, per the design. The real app is unary (issue #22 covers real token
// streaming) — this is a timed cycle of static labels for the single pending
// request, not a stream. These tests lock the accessible contract (a status
// region announcing the wait) and the label cycling on a timer.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import TypingIndicator from "./typing-indicator";

describe("TypingIndicator", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is an accessible status region announcing the wait", () => {
    render(<TypingIndicator />);

    expect(
      screen.getByRole("status", { name: /assistant is thinking/i }),
    ).toBeInTheDocument();
  });

  it("starts on the retrieval-agent label", () => {
    render(<TypingIndicator />);

    expect(
      screen.getByText(/retrieval agent.*searching qdrant/i),
    ).toBeInTheDocument();
  });

  it("switches to the QA-agent label after the retrieval phase elapses", () => {
    render(<TypingIndicator />);

    act(() => {
      vi.advanceTimersByTime(1200);
    });

    expect(
      screen.getByText(/qa agent.*synthesizing/i),
    ).toBeInTheDocument();
  });
});
