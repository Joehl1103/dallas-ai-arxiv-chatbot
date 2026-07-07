# Stub Login Page Implementation Plan (Issue #26)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Username-only login page (find-or-create via `POST /api/login`) that identifies the user, persists to localStorage, and guards the chat and ingest routes.

**Architecture:** An `AuthProvider` React context holds the logged-in user and persists it to localStorage. A `RequireAuth` wrapper redirects logged-out visitors to `/login`. The login page calls a new `loginApi` function. `useChat` gains a `userId` parameter so chat requests carry the real user id instead of the hardcoded `"anon"`.

**Tech Stack:** Vite + React 19 + TypeScript, react-router v7 (`react-router` package), vitest + @testing-library/react (jsdom), shadcn-style components in `src/components/ui/`.

**Spec:** `docs/superpowers/specs/2026-07-07-login-page-design.md`. Backend counterpart is issue #28 — this plan touches **only `app-frontend/`**.

## Global Constraints

- Work in worktree `.worktrees/issue-26`, branch `feature/26-login-page`. All paths below are relative to `app-frontend/` inside that worktree unless noted.
- Run tests with `npm test -- --run` from `app-frontend/` (vitest).
- localStorage key is exactly `arxiv-chat-user`.
- Contract (frozen, from #26): `POST /api/login` body `{ "username": string }` → `200 { "id": string, "username": string }`.
- Coding style: explicit variable declarations, `if/else` over ternaries, no `reduce`/complex destructuring. Comprehensive comments on functions and tests. Match the comment density of the existing files.
- Frontend must NOT gain any backend code. Login failing against a not-yet-implemented backend is expected behavior (shows an inline error).
- Commit messages: terse, conventional, referencing #26. End every commit body with:
  `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01W9Z3QWjeNvagGpxcpV4tX2`

---

### Task 1: `loginApi` + auth types

**Files:**
- Modify: `src/lib/types.ts` (append)
- Modify: `src/lib/api.ts` (append)
- Test: `src/lib/api.test.ts` (append a `describe` block)

**Interfaces:**
- Consumes: existing `API_BASE_URL` from `src/lib/api.ts`.
- Produces: `AuthUser { id: string; username: string }` and `LoginRequest { username: string }` types in `@/lib/types`; `loginApi(request: LoginRequest, signal?: AbortSignal): Promise<AuthUser>` in `@/lib/api`.

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/api.test.ts` (reuse the existing `jsonResponse` helper in that file):

```ts
// ---------------------------------------------------------------------------
// loginApi — username-only login (find-or-create, issue #26). The backend
// endpoint is being built separately (#28); these tests pin the contract.
// ---------------------------------------------------------------------------

const sampleLoginResponse: AuthUser = {
  id: "3f8a2c1e-0000-0000-0000-000000000000",
  username: "joe",
};

describe("loginApi", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POSTs the username as JSON to the /api/login endpoint", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(sampleLoginResponse));

    await loginApi({ username: "joe" });

    expect(fetchMock).toHaveBeenCalledOnce();
    const callArgs = fetchMock.mock.calls[0];
    const calledUrl = callArgs[0] as string;
    const calledInit = callArgs[1] as RequestInit;
    expect(calledUrl).toContain("/api/login");
    expect(calledInit.method).toBe("POST");
    expect(calledInit.headers).toMatchObject({
      "Content-Type": "application/json",
    });
    expect(JSON.parse(calledInit.body as string)).toEqual({ username: "joe" });
  });

  it("returns the parsed AuthUser JSON body", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(sampleLoginResponse));

    const result = await loginApi({ username: "joe" });

    expect(result.id).toBe(sampleLoginResponse.id);
    expect(result.username).toBe("joe");
  });

  it("throws when the response is not ok", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ error: "boom" }, 500));

    await expect(loginApi({ username: "joe" })).rejects.toThrow();
  });

  it("lets network errors propagate", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(loginApi({ username: "joe" })).rejects.toThrow(
      "Failed to fetch",
    );
  });
});
```

Also extend the type-only import at the top of the test file to include `AuthUser`, and import `loginApi` from `./api`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd app-frontend && npm test -- --run src/lib/api.test.ts`
Expected: FAIL — `loginApi` / `AuthUser` are not exported.

- [ ] **Step 3: Write minimal implementation**

Append to `src/lib/types.ts`:

```ts
// The user identity returned by POST /api/login. Username-only stub auth:
// the backend find-or-creates the users row (issues #26 / #28).
export interface AuthUser {
  id: string;
  username: string;
}

// The request body sent to the backend POST /api/login endpoint.
export interface LoginRequest {
  username: string;
}
```

Append to `src/lib/api.ts` (and add `AuthUser`, `LoginRequest` to its type import):

```ts
// Logs a user in by username. The backend find-or-creates the matching
// `users` row and returns its identity — first-time and returning users go
// through the identical path (issue #26). Throws on a non-OK response;
// network errors propagate to the caller.
export async function loginApi(
  request: LoginRequest,
  signal?: AbortSignal,
): Promise<AuthUser> {
  const response = await fetch(`${API_BASE_URL}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`);
  }

  const data: AuthUser = await response.json();
  return data;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd app-frontend && npm test -- --run src/lib/api.test.ts`
Expected: PASS (all describe blocks in the file).

- [ ] **Step 5: Commit**

```bash
git add src/lib/types.ts src/lib/api.ts src/lib/api.test.ts
git commit -m "feat(frontend)(#26): loginApi + AuthUser contract types"
```

---

### Task 2: `useAuth` context hook

**Files:**
- Create: `src/hooks/use-auth.tsx`
- Test: `src/hooks/use-auth.test.tsx`

**Interfaces:**
- Consumes: `loginApi` from Task 1.
- Produces: `AuthProvider({ children })` component; `useAuth(): { user: AuthUser | null; login(username: string): Promise<void>; logout(): void }`; exported const `AUTH_STORAGE_KEY = "arxiv-chat-user"`.

- [ ] **Step 1: Write the failing tests**

Create `src/hooks/use-auth.test.tsx`:

```tsx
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd app-frontend && npm test -- --run src/hooks/use-auth.test.tsx`
Expected: FAIL — module `./use-auth` does not exist.

- [ ] **Step 3: Write the implementation**

Create `src/hooks/use-auth.tsx`:

```tsx
// use-auth.tsx — auth state for the whole app (issue #26). AuthProvider
// holds the logged-in user (or null) and persists it to localStorage so a
// page refresh keeps you logged in. Components read and change it through
// the useAuth() hook.
import { createContext, useContext, useState, useCallback } from "react";
import type { ReactNode } from "react";
import { loginApi } from "@/lib/api";
import type { AuthUser } from "@/lib/types";

// The localStorage key holding the logged-in user as JSON.
export const AUTH_STORAGE_KEY = "arxiv-chat-user";

interface AuthContextValue {
  user: AuthUser | null;
  login: (username: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Read the persisted user from localStorage. A missing or corrupt value
// (e.g. hand-edited JSON) is treated as logged out rather than crashing.
function readStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (raw === null) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    const hasValidShape =
      typeof parsed.id === "string" && typeof parsed.username === "string";
    if (hasValidShape) {
      return { id: parsed.id, username: parsed.username };
    }
    return null;
  } catch {
    return null;
  }
}

// Wraps the app; every component below it can call useAuth().
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(readStoredUser);

  // Log in by username: the backend find-or-creates the user. On success
  // the user is stored in state + localStorage; on failure the error
  // propagates so the login form can show it.
  const login = useCallback(async (username: string) => {
    const loggedIn = await loginApi({ username: username });
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(loggedIn));
    setUser(loggedIn);
  }, []);

  // Log out: forget the user everywhere. Route guards react by
  // redirecting to /login.
  const logout = useCallback(() => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user: user, login: login, logout: logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// Read the auth context. Throws when there is no provider above so a
// missing <AuthProvider> fails loudly in development instead of silently
// behaving as logged out.
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd app-frontend && npm test -- --run src/hooks/use-auth.test.tsx`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-auth.tsx src/hooks/use-auth.test.tsx
git commit -m "feat(frontend)(#26): useAuth context with localStorage persistence"
```

---

### Task 3: LoginPage component

**Files:**
- Create: `src/components/login-page.tsx` (single file — one component, no folder needed)
- Test: `src/components/login-page.test.tsx`

**Interfaces:**
- Consumes: `useAuth` from Task 2; `Button`, `Input` from `src/components/ui/`.
- Produces: default export `LoginPage` — the `/login` route element.

- [ ] **Step 1: Write the failing tests**

Create `src/components/login-page.test.tsx`:

```tsx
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
```

Note: if `@testing-library/user-event` is not in `package.json`, install it first with `npm install --save-dev @testing-library/user-event`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd app-frontend && npm test -- --run src/components/login-page.test.tsx`
Expected: FAIL — module `./login-page` does not exist.

- [ ] **Step 3: Write the implementation**

Create `src/components/login-page.tsx`:

```tsx
// login-page.tsx — the /login route (issue #26). Username-only entry:
// submitting calls POST /api/login via useAuth().login, which
// find-or-creates the user, then returns the visitor to the page the
// route guard bounced them from (or chat by default).
import { useState } from "react";
import { useLocation, useNavigate, Navigate } from "react-router";
import type { FormEvent } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Where to go after login: the page RequireAuth bounced us from, or chat.
  let destination = "/";
  if (location.state !== null && typeof location.state === "object") {
    const from = (location.state as { from?: unknown }).from;
    if (typeof from === "string") {
      destination = from;
    }
  }

  // Someone already logged in has no business on /login.
  if (auth.user !== null) {
    return <Navigate to="/" replace />;
  }

  // Submit the form: skip empty usernames, show an inline error when the
  // backend is unreachable or rejects the request.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = username.trim();
    if (trimmed.length === 0) {
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await auth.login(trimmed);
      navigate(destination, { replace: true });
    } catch {
      setError("Could not log in. Please try again.");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex h-screen items-center justify-center bg-background text-foreground">
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-border p-8"
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold">arXiv Chatbot</h1>
          <p className="text-sm text-muted-foreground">
            Enter a username to log in. New usernames are registered
            automatically.
          </p>
        </div>
        <Input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="username"
          aria-label="Username"
          autoFocus
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Logging in…" : "Log in"}
        </Button>
        {error !== null && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
```

(The `isSubmitting ? … : …` label is a simple two-state display ternary — acceptable; do not nest further.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd app-frontend && npm test -- --run src/components/login-page.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/login-page.tsx src/components/login-page.test.tsx package.json package-lock.json
git commit -m "feat(frontend)(#26): username-only login page"
```

(Only include package files if user-event was installed.)

---

### Task 4: RequireAuth guard + route wiring

**Files:**
- Create: `src/components/require-auth.tsx`
- Test: `src/components/require-auth.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/main.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**
- Consumes: `useAuth`/`AuthProvider` (Task 2), `LoginPage` (Task 3).
- Produces: default export `RequireAuth({ children })`; the final route table (`/login` public; `/` and `/ingest` guarded).

- [ ] **Step 1: Write the failing tests**

Create `src/components/require-auth.test.tsx`:

```tsx
// require-auth.test.tsx — behavioral spec for the route guard (issue #26):
// logged out → redirected to /login; logged in → children render.
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router";
import RequireAuth from "./require-auth";
import { AuthProvider, AUTH_STORAGE_KEY } from "@/hooks/use-auth";

// Render a guarded probe page at /protected with a /login probe route.
function renderGuarded() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/protected"]}>
        <Routes>
          <Route path="/login" element={<p>login page probe</p>} />
          <Route
            path="/protected"
            element={
              <RequireAuth>
                <p>protected content</p>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("RequireAuth", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("redirects to /login when nobody is logged in", () => {
    renderGuarded();

    expect(screen.getByText("login page probe")).toBeInTheDocument();
    expect(screen.queryByText("protected content")).not.toBeInTheDocument();
  });

  it("renders the protected content when a user is logged in", () => {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ id: "u-1", username: "joe" }),
    );

    renderGuarded();

    expect(screen.getByText("protected content")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd app-frontend && npm test -- --run src/components/require-auth.test.tsx`
Expected: FAIL — module `./require-auth` does not exist.

- [ ] **Step 3: Write RequireAuth**

Create `src/components/require-auth.tsx`:

```tsx
// require-auth.tsx — route guard (issue #26). Wraps a protected page;
// when nobody is logged in it redirects to /login, remembering where the
// visitor was headed so LoginPage can send them back after login.
import { Navigate, useLocation } from "react-router";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";

export default function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.user === null) {
    return (
      <Navigate to="/login" replace state={{ from: location.pathname }} />
    );
  }
  return <>{children}</>;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd app-frontend && npm test -- --run src/components/require-auth.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Wire the routes and provider**

Replace the `Routes` body in `src/App.tsx`:

```tsx
// App.tsx — route table. The router itself (BrowserRouter) is mounted in
// main.tsx; add new views here as a Route plus a link in AppNav. Chat and
// ingest require a logged-in user (issue #26); /login is public.
import { Routes, Route, Navigate } from "react-router";
import ChatPage from "@/components/chat-page";
import IngestPage from "@/components/ingest-page";
import LoginPage from "@/components/login-page";
import RequireAuth from "@/components/require-auth";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <ChatPage />
          </RequireAuth>
        }
      />
      <Route
        path="/ingest"
        element={
          <RequireAuth>
            <IngestPage />
          </RequireAuth>
        }
      />
      {/* Unknown paths fall back to the chat view. */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
```

Update `src/main.tsx` to mount the provider:

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import App from "./App.tsx";
import { AuthProvider } from "@/hooks/use-auth";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
);
```

- [ ] **Step 6: Update `src/App.test.tsx` for the guarded routes**

The route tests now need a logged-in user (guarded routes redirect otherwise) and an `AuthProvider`. Update the file:

```tsx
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
```

- [ ] **Step 7: Run the full suite**

Run: `cd app-frontend && npm test -- --run`
Expected: PASS. If chat-page or ingest-page tests fail with "useAuth must be used inside <AuthProvider>", that fix belongs to Tasks 5–6 (which introduce the dependency) — it should NOT happen yet because ChatPage/AppNav don't call useAuth until then.

- [ ] **Step 8: Commit**

```bash
git add src/components/require-auth.tsx src/components/require-auth.test.tsx src/App.tsx src/App.test.tsx src/main.tsx
git commit -m "feat(frontend)(#26): guard chat and ingest routes behind login"
```

---

### Task 5: `useChat` carries the real user id

**Files:**
- Modify: `src/hooks/use-chat.ts`
- Modify: `src/hooks/use-chat.test.ts`
- Modify: `src/components/chat-page/index.tsx`
- Possibly modify: `src/components/chat-page/chat-page.test.tsx` (AuthProvider wrapper + stored user)

**Interfaces:**
- Consumes: `useAuth` (Task 2).
- Produces: `useChat(userId: string)` — signature change; all callers updated in this task.

- [ ] **Step 1: Update the hook tests first**

In `src/hooks/use-chat.test.ts`: every `renderHook(() => useChat())` becomes `renderHook(() => useChat("user-123"))`, and wherever the test asserts on the request body sent to `askApi`/fetch, assert `user_id: "user-123"` instead of `"anon"`. Add one focused test if no body assertion exists:

```ts
it("sends the caller's userId as user_id", async () => {
  // arrange a successful response, send one message, then inspect the
  // request body the hook posted.
  // (adapt to this file's existing mocking style — it may mock askApi
  // rather than fetch)
  expect(sentBody.user_id).toBe("user-123");
});
```

Read the existing file first and follow its mocking style exactly.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd app-frontend && npm test -- --run src/hooks/use-chat.test.ts`
Expected: FAIL — `useChat` takes no parameter / body still `"anon"`.

- [ ] **Step 3: Update the hook and its caller**

In `src/hooks/use-chat.ts`:
- Change the signature to `export function useChat(userId: string) {`.
- In `runSend`, change `user_id: "anon"` to `user_id: userId`.
- Add `userId` to `runSend`'s `useCallback` dependency array.

In `src/components/chat-page/index.tsx`:

```tsx
import { useAuth } from "@/hooks/use-auth";
// ...
export default function ChatPage() {
  const auth = useAuth();
  // RequireAuth guarantees a logged-in user on this page; the empty-string
  // branch only satisfies the type checker during the redirect render.
  let userId = "";
  if (auth.user !== null) {
    userId = auth.user.id;
  }
  const chat = useChat(userId);
  // ... rest unchanged
```

- [ ] **Step 4: Run the full suite; fix chat-page tests**

Run: `cd app-frontend && npm test -- --run`
`chat-page.test.tsx` will now fail with "useAuth must be used inside <AuthProvider>". Fix by wrapping its render in `<AuthProvider>` and seeding `localStorage` with `{ id: "u-1", username: "joe" }` under `AUTH_STORAGE_KEY` in `beforeEach` (import both from `@/hooks/use-auth`), plus `localStorage.clear()` in cleanup.
Expected after fix: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-chat.ts src/hooks/use-chat.test.ts src/components/chat-page/index.tsx src/components/chat-page/chat-page.test.tsx
git commit -m "feat(frontend)(#26): chat requests carry the logged-in user id"
```

---

### Task 6: AppNav shows username + logout

**Files:**
- Modify: `src/components/app-nav.tsx`
- Create: `src/components/app-nav.test.tsx`
- Possibly modify: `src/components/ingest-page/ingest-page.test.tsx` (AuthProvider wrapper, same recipe as Task 5 Step 4)

**Interfaces:**
- Consumes: `useAuth` (Task 2), `Button` from `src/components/ui/button`.
- Produces: nav bar with username label + "Log out" button; clicking logout clears auth (RequireAuth then redirects — no navigation code needed here).

- [ ] **Step 1: Write the failing tests**

Create `src/components/app-nav.test.tsx`:

```tsx
// app-nav.test.tsx — behavioral spec for the header nav (issue #26):
// shows who is logged in and offers a logout that clears the stored user.
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import AppNav from "./app-nav";
import { AuthProvider, AUTH_STORAGE_KEY } from "@/hooks/use-auth";

// AppNav uses NavLink and useAuth, so it needs both providers.
function renderNav() {
  return render(
    <AuthProvider>
      <MemoryRouter>
        <AppNav />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("AppNav auth display", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows the logged-in username and a logout button", () => {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ id: "u-1", username: "joe" }),
    );

    renderNav();

    expect(screen.getByText("joe")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /log out/i }),
    ).toBeInTheDocument();
  });

  it("clears the stored user when logout is clicked", async () => {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ id: "u-1", username: "joe" }),
    );
    const user = userEvent.setup();
    renderNav();

    await user.click(screen.getByRole("button", { name: /log out/i }));

    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });

  it("shows neither username nor logout when logged out", () => {
    renderNav();

    expect(screen.queryByRole("button", { name: /log out/i })).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd app-frontend && npm test -- --run src/components/app-nav.test.tsx`
Expected: FAIL — no username / logout rendered.

- [ ] **Step 3: Update AppNav**

Replace `src/components/app-nav.tsx`:

```tsx
// app-nav.tsx — the shared header navigation. One NavLink per routed view;
// when a new view is added in App.tsx, add its link here. Also shows who
// is logged in with a logout button (issue #26) — logging out clears the
// user, and the route guard then redirects to /login.

import { NavLink } from "react-router";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";

const LINKS = [
  { to: "/", label: "Chat" },
  { to: "/ingest", label: "Ingest" },
];

export default function AppNav() {
  const auth = useAuth();

  return (
    <nav aria-label="Main" className="flex items-center gap-3">
      <div className="flex items-center gap-1">
        {LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.to === "/"}
            className={({ isActive }) =>
              cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                isActive
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )
            }
          >
            {link.label}
          </NavLink>
        ))}
      </div>
      {auth.user !== null && (
        <div className="flex items-center gap-2 border-l border-border pl-3">
          <span className="text-xs text-muted-foreground">
            {auth.user.username}
          </span>
          <Button variant="ghost" size="xs" onClick={auth.logout}>
            Log out
          </Button>
        </div>
      )}
    </nav>
  );
}
```

- [ ] **Step 4: Run the full suite; fix ingest-page tests**

Run: `cd app-frontend && npm test -- --run`
`ingest-page.test.tsx` (and any other test rendering a header) will fail with the missing-provider error; apply the same AuthProvider + seeded localStorage recipe as Task 5 Step 4.
Expected after fix: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/app-nav.tsx src/components/app-nav.test.tsx src/components/ingest-page/ingest-page.test.tsx
git commit -m "feat(frontend)(#26): show username + logout in the nav"
```

---

### Task 7: Docs, full verification, live browser check

**Files:**
- Modify: `README.md` (repo root — Architecture/Features section) and/or `app-frontend/README.md` if one exists
- No source changes expected.

- [ ] **Step 1: Full test suite + typecheck + build**

Run from `app-frontend/`:
```bash
npm test -- --run
npm run build
```
Expected: all tests pass; `tsc`/vite build clean.

- [ ] **Step 2: Update README**

Add a short "Login" note to the root `README.md`: username-only stub login guards the chat/ingest pages; contract `POST /api/login { username } → { id, username }`; backend half tracked in #28; logged-in user stored in localStorage (`arxiv-chat-user`).

- [ ] **Step 3: Live browser verification**

Start the dev server (`npm run dev` in `app-frontend/`) and verify with the Chrome extension:
1. Visiting `/` while logged out lands on `/login`.
2. Submitting a username with the backend down shows the inline error (expected until #28 lands).
3. Manually seed localStorage key `arxiv-chat-user` with `{"id":"u-1","username":"joe"}` (via devtools/javascript tool), reload — chat renders, nav shows "joe" + Log out.
4. Click Log out — back at `/login`.

- [ ] **Step 4: Commit docs**

```bash
git add README.md
git commit -m "docs(#26): document stub login in README"
```

---

## Final step (session lead, not a subagent)

Push the branch, open a PR against `master` titled `feat(frontend)(#26): stub login page with route guard`, body includes: Mermaid flowchart of the login/guard flow, Summary, and the Acceptance Criteria checklist copied from issue #26 (frontend items only, noting `POST /api/login` backend half is #28). Move #26 to "In Review". Do NOT merge.
