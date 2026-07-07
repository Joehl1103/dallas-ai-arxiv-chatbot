# Stub Login Page — Design (Issue #26)

Date: 2026-07-07
Issue: [#26](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/26)
Backend counterpart: [#28](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/28)

## Goal

Username-only login/register (single flow: find-or-create) that identifies the user
and guards the chat and ingest pages. Frontend-only — the backend endpoint
(`POST /api/login`) is being built separately against the new database (#28).
Until it lands, submitting the login form shows a visible error; that is expected.

## Contract (frozen, from #26)

- `POST /api/login` body `{ "username": string }` → `200 { "id": string, "username": string }`
- `POST /api/chat` body gains optional `user_id: string`

## Components

1. **`src/hooks/use-auth.tsx`** — `AuthProvider` context + `useAuth()` hook.
   - State: `user: { id, username } | null`, seeded from `localStorage` key `arxiv-chat-user` on mount.
   - `login(username)`: calls `api.login`, saves user to state + localStorage.
   - `logout()`: clears state + localStorage.
   - Context (not per-page localStorage reads) so all components react to
     login/logout consistently.

2. **`src/components/login-page/`** — `/login` route.
   - One username `Input` + submit `Button` (existing shadcn components).
   - Only validation: non-empty.
   - API failure → inline error message, user stays on the page.
   - Already-logged-in visitors to `/login` are redirected away.

3. **`RequireAuth`** wrapper (in `App.tsx` or alongside it).
   - Wraps chat (`/`) and ingest (`/ingest`) routes.
   - No user → `<Navigate to="/login" />`, remembering the intended
     destination so login returns you there.

4. **`src/lib/api.ts`** — add `login(username)` posting to `/api/login`,
   following the existing `askApi` error-handling pattern.

5. **`src/hooks/use-chat.ts`** — chat requests include the logged-in user's
   `id` as `user_id` (third AC of #26).

6. **`AppNav`** — shows the logged-in username and a logout button.

## Data flow

localStorage ⇄ AuthProvider → (RequireAuth guards routes) → pages.
LoginPage → useAuth.login → api.login → POST /api/login → store user → redirect.

## Error handling

- Login API failure (network, 4xx/5xx): inline error on the login form.
- Corrupt localStorage value: treated as logged out (parse defensively).

## Testing (TDD, mocked fetch — as the existing suites do)

- `use-auth` tests: seed from localStorage, login stores, logout clears, corrupt value → null.
- `login-page` tests: renders input+button, empty submit blocked, success stores+redirects, API error shown.
- `RequireAuth` tests: logged out → redirected to /login; logged in → children render.
- `api.login` tests: request shape, response parse, error path.
- `use-chat` test update: request body includes `user_id`.

## Out of scope

Passwords, real auth, token expiry, sessions/history (backend, #28), any app-backend changes.
