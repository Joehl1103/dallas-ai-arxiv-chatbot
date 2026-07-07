# arxiv.chat — Frontend

The UI-only chat interface for `arxiv.chat`. Renders the chat column (header, message thread, composer, error/empty states). Built with Vite + React + TypeScript + Tailwind v4 + shadcn v4.

## Stack

- **Runtime:** React 19 + TypeScript
- **Build tool:** Vite 8
- **Styles:** Tailwind CSS v4 + shadcn v4 chat components
- **Font:** Geist variable
- **Tests:** Vitest + Testing Library (50 tests)
- **Prerequisites:** Node 20+

## Setup

```bash
# Install dependencies
npm install

# Start the dev server (http://localhost:5173)
npm run dev

# Run tests (50/50 should pass)
npm test

# Production build
npm run build
```

Other scripts:

- `npm run lint` — lint with oxlint
- `npm run format` — format all files with Prettier (writes changes)
- `npm run format:check` — verify formatting without writing (used in CI)
- `npm run preview` — preview the production build locally

Code style is enforced by Prettier (`.prettierrc.json`): semicolons required, double quotes, trailing commas.

## Environment Variable

Copy `.env.example` to `.env.local` and set the backend URL:

```bash
cp .env.example .env.local
```

| Variable       | Default                 | Description                                          |
| -------------- | ----------------------- | ---------------------------------------------------- |
| `VITE_API_URL` | `http://localhost:3001` | Base URL of the backend that serves `POST /api/chat` |

**Note:** With the backend running (see `backend/README.md`), sending a message
posts to `POST /api/chat` and renders the returned answer plus its cited
sources. If the backend is unreachable, the turn falls into an error/Retry
state by design.

## Architecture

```
ChatPage (UI shell)
  └── useChat hook (message state + send)
        └── askApi (single network seam)
              └── fetch → ${VITE_API_URL}/api/chat  →  parsed AskResponse JSON
```

- `src/lib/types.ts` — shared contract types (`ChatMessage`, `AskRequest`, `AskResponse`, `Source`, `Usage`, `Role`)
- `src/lib/api.ts` — `askApi`: posts to `/api/chat`, throws on non-OK responses, returns the parsed `AskResponse`
- `src/hooks/use-chat.ts` — manages message list, writes the answer + sources onto the assistant turn, error state + retry
- `src/hooks/use-auth.tsx` — `AuthProvider`/`useAuth`: holds the logged-in user (or `null`), seeds it from `localStorage` (key `arxiv-chat-user`) on mount, and exposes `login(username)` (calls `loginApi`, persists on success) and `logout()` (clears state + storage). Stub username-only auth (issue #26).
- `src/components/login-page.tsx` — the username-only login form; already-logged-in visitors are redirected away (to wherever they were headed, or `/` by default), and a successful login sends them to that same destination.
- `src/components/require-auth.tsx` — `RequireAuth` route guard: renders its children when a user is logged in, otherwise redirects to `/login` and remembers the original path (via router `state`) so `LoginPage` can send the visitor back after logging in.
- `src/components/chat-page/` — the chat UI. The folder tree mirrors the component tree: one file per component, and a sub-component with children of its own becomes a folder whose `index.tsx` is the parent (`chat-turn/` → `assistant-bubble/` → `sources/`)
- `src/components/ingest-page/` — the ingest stub page, same convention; all its panels are direct children of the page so they sit as flat files next to `index.tsx`

## Scope / Future State

This build covers the chat column only. The following are intentionally deferred:

- Left sidebar (session history, Documents, Preferences, user profile)
- Relations tab (paper-relationship graph)
- Streaming status line and SOURCES citation cards
- Attachment and Voice composer buttons
- Model selector chip
- Dark/light theme toggle

See `docs/superpowers/plans/2026-06-30-arxiv-chatbot-ui.md` (Future State section) and `docs/reference/design/` for the full design reference.
