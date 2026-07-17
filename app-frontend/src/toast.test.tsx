// toast.test.tsx — behavioral spec for the shared toast context (issue #97).
//
// ToastProvider owns the single mounted Toast; useToast().show(message)
// makes it appear. Both AppNav (locked-chat notice) and SourcesPage (unlock
// confirmation) fire toasts through this one hook, so there is exactly one
// toast on screen at a time and one place that mounts/dismisses it.

import { describe, it, expect, vi } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider, useToast } from "./toast";

// A tiny consumer that fires a toast when its button is clicked, so tests can
// exercise the real useToast()/ToastProvider wiring instead of a mock.
function ShowToastButton({ message }: { message: string }) {
  const { show } = useToast();
  return (
    <button type="button" onClick={() => show(message)}>
      fire
    </button>
  );
}

describe("ToastProvider / useToast", () => {
  it("renders no toast until show() is called", () => {
    render(
      <ToastProvider>
        <ShowToastButton message="hello" />
      </ToastProvider>,
    );

    // role="status" is the Toast component's landmark; nothing before show().
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("mounts the toast with the given message when show() is called", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ShowToastButton message="Corpus ready · chat unlocked" />
      </ToastProvider>,
    );

    await user.click(screen.getByRole("button", { name: "fire" }));

    const toast = screen.getByRole("status");
    expect(toast).toHaveTextContent("Corpus ready · chat unlocked");
  });

  it("auto-dismisses the toast after its timeout, clearing it from the DOM", () => {
    // Fake timers here, so we drive the click with fireEvent (synchronous)
    // rather than userEvent — userEvent's own internal timers don't advance
    // under fake timers and would hang the test.
    vi.useFakeTimers();
    try {
      render(
        <ToastProvider>
          <ShowToastButton message="bye soon" />
        </ToastProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "fire" }));
      expect(screen.getByRole("status")).toBeInTheDocument();

      // The presentational Toast auto-dismisses after 2200ms; the provider's
      // onDismiss must then unmount it. Advance past that window.
      act(() => {
        vi.advanceTimersByTime(2300);
      });

      expect(screen.queryByRole("status")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("throws if useToast is used outside a ToastProvider", () => {
    // Rendering a bare consumer with no provider should fail loudly rather
    // than silently returning undefined — mirrors useTheme's guard.
    function Bare() {
      useToast();
      return null;
    }
    expect(() => render(<Bare />)).toThrow(/ToastProvider/);
  });
});
