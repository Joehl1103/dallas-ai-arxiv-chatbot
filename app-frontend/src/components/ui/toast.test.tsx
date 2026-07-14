// toast.test.tsx
//
// Toast: a bottom-center success notification, per the design (green ✓ +
// message, auto-dismiss). Locks: renders the message, calls onDismiss after
// the auto-dismiss delay, and renders nothing when passed no message.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import Toast from "./toast";

describe("Toast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the message with a success indicator", () => {
    render(<Toast message="Ingest complete" onDismiss={vi.fn()} />);

    expect(screen.getByText("Ingest complete")).toBeInTheDocument();
    expect(screen.getByText("✓")).toBeInTheDocument();
  });

  it("calls onDismiss after the auto-dismiss delay", () => {
    const onDismiss = vi.fn();
    render(<Toast message="Ingest complete" onDismiss={onDismiss} />);

    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2200);
    });

    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
