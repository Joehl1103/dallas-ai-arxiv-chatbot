// login-page.test.tsx — behavioral spec for the /login route (issue #26):
// single username field, non-empty guard, success stores + redirects,
// failure shows an inline error and keeps you on the page.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import LoginPage from "./login-page";
import { AuthProvider, AUTH_STORAGE_KEY } from "@/hooks/use-auth";
import type { AuthUser } from "@/lib/types";

const sampleUser: AuthUser = { id: "u-1", username: "joe" };

// Build a Response whose JSON body is the given object.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { "Content-Type": "application/json" },
  });
}

// A router history entry: either a plain path or a location object carrying
// state (mirrors what RequireAuth passes when it bounces a visitor here).
type RouterEntry = string | { pathname: string; state: { from: string } };

// Render the login page at /login with a probe element at the destination
// route so redirects are observable.
function renderLoginPage(initialEntry: RouterEntry = "/login") {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>chat page probe</p>} />
          <Route path="/ingest" element={<p>ingest page probe</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("LoginPage", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders a username input and a submit button", () => {
    renderLoginPage();

    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /log in/i })).toBeInTheDocument();
  });

  it("does not call the API when the username is empty", async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(screen.getByRole("button", { name: /log in/i }));

    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("logs in and redirects to the chat page on success", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(sampleUser));
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText(/username/i), "joe");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    await waitFor(() => {
      expect(screen.getByText("chat page probe")).toBeInTheDocument();
    });
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    expect(JSON.parse(stored as string)).toEqual(sampleUser);
  });

  it("returns the visitor to the page the route guard bounced them from", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(sampleUser));
    const user = userEvent.setup();
    // Mount as if RequireAuth redirected here from /ingest, stashing the
    // original destination in router state.
    renderLoginPage({ pathname: "/login", state: { from: "/ingest" } });

    await user.type(screen.getByLabelText(/username/i), "joe");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    // Login should send the visitor back to /ingest, not the chat default.
    await waitFor(() => {
      expect(screen.getByText("ingest page probe")).toBeInTheDocument();
    });
  });

  it("shows an inline error and stays on the page when login fails", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ error: "down" }, 502));
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText(/username/i), "joe");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
  });

  it("redirects an already-logged-in visitor away from /login", () => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(sampleUser));

    renderLoginPage();

    expect(screen.getByText("chat page probe")).toBeInTheDocument();
  });
});
