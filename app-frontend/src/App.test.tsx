// frontend/src/App.test.tsx
//
// Locks the route table: "/" renders the chat view, "/ingest" the ingest
// view, unknown paths fall back to chat, and all of it sits behind the
// login guard (issue #26) — logged out, every page redirects to /login.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import App from "./App";
import * as useChatModule from "@/hooks/use-chat";
import { AuthProvider, AUTH_STORAGE_KEY } from "@/hooks/use-auth";

function renderAt(path: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </AuthProvider>,
  );
}

// Store a user so the guarded routes render instead of redirecting.
function logInAsJoe() {
  localStorage.setItem(
    AUTH_STORAGE_KEY,
    JSON.stringify({ id: "u-1", username: "joe" }),
  );
}

describe("App routes", () => {
  beforeEach(() => {
    localStorage.clear();
    // ChatPage consumes useChat; stub it so no network is involved.
    vi.spyOn(useChatModule, "useChat").mockReturnValue({
      messages: [],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the chat page at / when logged in", () => {
    logInAsJoe();
    renderAt("/");
    expect(screen.getByText("How can I help you today?")).toBeInTheDocument();
  });

  it("renders the ingest page at /ingest when logged in", () => {
    logInAsJoe();
    renderAt("/ingest");
    expect(
      screen.getByRole("button", { name: /ingest papers/i }),
    ).toBeInTheDocument();
  });

  it("redirects unknown paths to the chat page", () => {
    logInAsJoe();
    renderAt("/no-such-page");
    expect(screen.getByText("How can I help you today?")).toBeInTheDocument();
  });

  it("redirects to /login when logged out", () => {
    renderAt("/");
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
  });
});
