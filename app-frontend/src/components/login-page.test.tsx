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

// Render the login page at /login with a probe element at the destination
// route so redirects are observable.
function renderLoginPage(initialPath = "/login") {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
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
