// use-auth.test.tsx — behavioral spec for the auth context (issue #26):
// seeding from localStorage, login via POST /api/login, logout, and
// defensive handling of corrupt stored values.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { AuthProvider, useAuth, AUTH_STORAGE_KEY } from "./use-auth";
import type { AuthUser } from "@/lib/types";

const sampleUser: AuthUser = { id: "u-1", username: "joe" };

// Every test renders the hook inside a real AuthProvider.
function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

// Build a Response whose JSON body is the given object.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("useAuth", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts logged out when localStorage is empty", () => {
    const { result } = renderHook(() => useAuth(), { wrapper: wrapper });

    expect(result.current.user).toBeNull();
  });

  it("seeds the user from localStorage on mount", () => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(sampleUser));

    const { result } = renderHook(() => useAuth(), { wrapper: wrapper });

    expect(result.current.user).toEqual(sampleUser);
  });

  it("treats a corrupt stored value as logged out", () => {
    localStorage.setItem(AUTH_STORAGE_KEY, "not-json{{");

    const { result } = renderHook(() => useAuth(), { wrapper: wrapper });

    expect(result.current.user).toBeNull();
  });

  it("login stores the returned user in state and localStorage", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(sampleUser));
    const { result } = renderHook(() => useAuth(), { wrapper: wrapper });

    await act(async () => {
      await result.current.login("joe");
    });

    expect(result.current.user).toEqual(sampleUser);
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    expect(JSON.parse(stored as string)).toEqual(sampleUser);
  });

  it("a failed login leaves you logged out and propagates the error", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ error: "down" }, 502));
    const { result } = renderHook(() => useAuth(), { wrapper: wrapper });

    await expect(
      act(async () => {
        await result.current.login("joe");
      }),
    ).rejects.toThrow();

    expect(result.current.user).toBeNull();
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });

  it("logout clears state and localStorage", async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(sampleUser));
    const { result } = renderHook(() => useAuth(), { wrapper: wrapper });

    act(() => {
      result.current.logout();
    });

    expect(result.current.user).toBeNull();
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });

  it("throws when used outside an AuthProvider", () => {
    // Silence React's error boundary noise for this intentional throw.
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => renderHook(() => useAuth())).toThrow(
      "useAuth must be used inside <AuthProvider>",
    );

    errorSpy.mockRestore();
  });
});
