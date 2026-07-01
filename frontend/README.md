# arxiv.chat — Frontend

The UI-only chat interface for `arxiv.chat`. Renders the chat column (header, message thread, composer, error/empty states). Built with Vite + React + TypeScript + Tailwind v4 + shadcn v4.

## Stack

- **Runtime:** React 19 + TypeScript
- **Build tool:** Vite 8
- **Styles:** Tailwind CSS v4 + shadcn v4 chat components
- **Font:** Geist variable
- **Tests:** Vitest + Testing Library (12 tests)
- **Prerequisites:** Node 20+

## Setup

```bash
# Install dependencies
npm install

# Start the dev server (http://localhost:5173)
npm run dev

# Run tests (12/12 should pass)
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

| Variable       | Default                 | Description                                     |
| -------------- | ----------------------- | ----------------------------------------------- |
| `VITE_API_URL` | `http://localhost:8000` | Base URL of the backend that serves `POST /ask` |

**Note:** The backend `POST /ask` endpoint does not exist yet. Sending a message will fail into an error/Retry state by design — this is expected, not a bug. To wire up a real backend, set `VITE_API_URL` to point at it.

## Architecture

```
ChatPage (UI shell)
  └── useChat hook (message state + streaming send loop)
        └── askApi (single network seam)
              └── fetch → ${VITE_API_URL}/ask
```

- `src/lib/types.ts` — shared contract types (`ChatMessage`, `AskRequest`, `Role`)
- `src/lib/api.ts` — `askApi`: posts to `/ask`, throws on non-OK responses
- `src/hooks/use-chat.ts` — manages message list, streaming accumulation, error + partial state, retry
- `src/components/chat-page.tsx` — renders the full chat UI using shadcn components

## Scope / Future State

This build covers the chat column only. The following are intentionally deferred:

- Left sidebar (session history, Documents, Preferences, user profile)
- Relations tab (paper-relationship graph)
- Streaming status line and SOURCES citation cards
- Attachment and Voice composer buttons
- Model selector chip
- Dark/light theme toggle

See `docs/superpowers/plans/2026-06-30-arxiv-chatbot-ui.md` (Future State section) and `docs/reference/design/` for the full design reference.
