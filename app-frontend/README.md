# arxiv.chat — Frontend

The home + chat + ingest UI for `arxiv.chat`: a hamburger-menu nav, a home
landing page (hero, CTAs, tech-stack summary, footer credit), the chat
column (header, reference sidebar, message thread with source-chip
citations, composer, empty/error states), and the ingest/papers page
(dropzone, status pills, success toast). Built with Vite + React +
TypeScript + Tailwind v4 + shadcn v4.

## Stack

- **Runtime:** React 19 + TypeScript
- **Build tool:** Vite 8
- **Styles:** Tailwind CSS v4 + shadcn v4 chat components, zinc dark palette
- **Fonts:** Geist Sans (self-hosted via `@fontsource-variable/geist`) + Geist Mono (Google Fonts, for arXiv ids/filenames/chunk text)
- **Tests:** Vitest + Testing Library
- **Prerequisites:** Node 20+

## Setup

```bash
# Install dependencies
npm install

# Start the dev server (http://localhost:5173)
npm run dev

# Run tests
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

- `src/lib/types.ts` — shared contract types (`ChatMessage`, `AskRequest`, `AskResponse`, `Source`, `Usage`, `Role`). `Source` carries optional `chunk_id`/`score`/`arxiv_id` for the richer citation data the agent service computes, which the current `/api/chat` contract doesn't forward yet — UI reading them degrades gracefully rather than fabricating values.
- `src/lib/api.ts` — `askApi` / `ingestApi`: the only fetch call sites, throw on non-OK responses, return the parsed response body
- `src/lib/arxiv-ids.ts` — the seed corpus: `CORPUS_PAPERS` (arXiv id + title per paper) plus the derived `HARDCODED_ARXIV_IDS` list. The reference sidebar reads the titles; the ingest page reads the id list. Titles are an interim hardcoded fixture until dynamic arXiv fetching lands (issue #65)
- `src/hooks/use-chat.ts` — manages message list, writes the answer + sources onto the assistant turn, error state + retry
- `src/components/app-nav.tsx` — the hamburger menu (Home, Chat, Papers, all live routes) plus the `ThemeToggle` button, shared by every page header
- `src/components/home-page/` — the `/` landing page: header, centered hero (✦ tile, eyebrow, headline, subtitle, "Start chatting"/"Manage papers" CTAs), a real tech-stack summary + chips, and the footer credit linking out to the two contributors' GitHub profiles
- `src/components/chat-page/` — the `/chat` UI: header, collapsible reference sidebar, message thread (source chips → `Source dialog`, shimmering retrieval/synthesis status while pending), composer, footer. The folder tree mirrors the component tree: one file per component, and a sub-component with children of its own becomes a folder whose `index.tsx` is the parent (`chat-turn/` → `assistant-bubble/` → `sources/`)
- `src/components/ingest-page/` — the `/ingest` page: a dashed dropzone that triggers the real ingest call, a paper list with per-paper status pills (queued/ingested/already indexed), result/error panels, and a success toast
- `src/components/ui/toast.tsx` — bottom-center auto-dismissing toast, used by the ingest page

## Scope / Future State

Deliberately deferred, tracked as gaps rather than fabricated in the UI:

- Real token streaming for chat responses (issue #22) — the pending-state status line is a timed label cycle over the existing unary `/api/chat` call, not a live stream
- Reference sidebar shows real paper titles + arXiv ids, but from a hardcoded fixture. Live metadata (abstract, authors, per-paper indexed status) and the design's status dot + expandable abstract need a backend route — tracked in issue #65
- Source dialog's cosine-score badge — only renders when `Source.score` is present; the current backend contract strips it (see `app-backend/src/server.ts`'s `narrowSource`)
- Real drag-and-drop PDF upload — the dropzone triggers the existing hardcoded-corpus ingest call
- Left sidebar (session history, Documents, Preferences, user profile), Relations tab, model selector chip

See `docs/superpowers/plans/2026-06-30-arxiv-chatbot-ui.md` and `docs/reference/design/` for the original design reference.
