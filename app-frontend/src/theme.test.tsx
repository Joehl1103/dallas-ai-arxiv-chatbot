// theme.test.tsx — behavioral spec for ThemeProvider/useTheme (issue #57).
//
// Covers the two contract points from the design doc:
//   1. toggleTheme() flips the in-memory theme state (dark <-> light).
//   2. An effect mirrors that state onto document.documentElement's "dark"
//      class, since every color in index.css is keyed off that class.
// No localStorage/matchMedia is exercised here on purpose — this feature is
// session-only by design (see docs/superpowers/specs/2026-07-12-theme-toggle-design.md).

import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { ThemeProvider, useTheme } from "./theme";

describe("useTheme", () => {
  // React state (and our test's <html> pollution) doesn't reset itself
  // between tests, so restore the class list after every test.
  afterEach(() => {
    cleanup();
    document.documentElement.classList.remove("dark");
  });

  it("starts in dark mode", () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    expect(result.current.theme).toBe("dark");
  });

  it("adds the dark class to <html> on mount, since dark is the default", () => {
    renderHook(() => useTheme(), { wrapper: ThemeProvider });

    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("flips theme state from dark to light when toggleTheme is called", () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    act(() => {
      result.current.toggleTheme();
    });

    expect(result.current.theme).toBe("light");
  });

  it("removes the dark class from <html> when toggled to light", () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    act(() => {
      result.current.toggleTheme();
    });

    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("flips back to dark (and restores the class) on a second toggle", () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    act(() => {
      result.current.toggleTheme();
    });
    act(() => {
      result.current.toggleTheme();
    });

    expect(result.current.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("throws a clear error when used outside ThemeProvider", () => {
    // Suppress the expected React error-boundary console noise for this
    // one assertion so test output stays readable.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => renderHook(() => useTheme())).toThrow(
      "useTheme must be used within a ThemeProvider",
    );

    consoleError.mockRestore();
  });
});
