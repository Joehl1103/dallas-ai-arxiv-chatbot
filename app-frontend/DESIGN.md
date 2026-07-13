# Design Decisions — arxiv.chat Frontend

A running log of the design decisions behind this frontend — UI/UX, layout,
component structure, and architecture. Each entry records **what** was decided,
**why**, and any **consequences** worth remembering. Append new decisions at the
top so the most recent context is easy to find.

The goal of this document is to answer "why is it built this way?" for a future
reader (including future us) without having to reverse-engineer it from the code.

Code-syntax and formatting rules do **not** live here — those are declared by
their config files (`.prettierrc.json` for formatting, `.oxlintrc.json` for lint
rules), which are the canonical, executable documentation for style.

---

## Session-only dark/light theme toggle (issue #57)

**Decision:** Implemented the theme toggle that issue #2 deferred. A
`ThemeProvider`/`useTheme` context (`src/theme.tsx`) owns `theme: "dark" |
"light"`, wraps `<App />` in `main.tsx`, and syncs state to the DOM by
toggling the `.dark` class on `<html>` in a `useEffect`. A `ThemeToggle`
button (`src/components/theme-toggle.tsx`, Sun/Moon from `lucide-react`) sits
in the shared `AppNav`, next to the hamburger menu button, so it appears
top-right on every page.

**Why:**

- `index.css` already shipped complete light (`:root`) and dark (`.dark`)
  shadcn token sets — every color was already driven by the `.dark` class, so
  the only missing piece was a runtime toggle for that class. No color/token
  work was needed.
- Kept intentionally session-only (no `localStorage`, no `matchMedia`) per
  product decision — reload always resets to dark, matching the existing
  static default in `index.html`.

**Consequences:**

- `index.html` keeps its static `class="dark"` on `<html>` as the pre-mount
  default; it matches the provider's initial state so there's no flash of the
  wrong theme on first paint.
- Full design: `docs/superpowers/specs/2026-07-12-theme-toggle-design.md`.

---

## Home landing page + route restructure: "/" is now Home, chat moved to "/chat" (issue #61)

**Decision:** Added a `/` landing page (`src/components/home-page/`) built
from the imported "ArXiv RAG Home" mockup: a centered hero (✦ tile,
"arxiv.chat" mono eyebrow, headline, subtitle), two CTAs ("Start chatting"
→ `/chat`, "Manage papers" → `/ingest`), a real tech-stack summary + chip
row (Ollama · Qdrant · FastAPI · Deep Agent · React/Vite · Express, replacing
the mockup's `[PLACEHOLDER]` copy and "Placeholder 1-4" chips), and a footer
credit linking to the two contributors' GitHub profiles. Since `/` now
renders Home, the chat page moved to `/chat`; unknown paths redirect to `/`
(Home) instead of the chat view. `app-nav.tsx`'s Home menu item — disabled
with a "soon" pill since #54 — became a live entry routing to `/`.

**Why:**

- A RAG chatbot with no landing page drops a first-time visitor straight
  into an empty chat composer with no context on what the app does or how
  to seed it with papers; a hero + CTAs + tech-stack explainer gives that
  orientation before asking for input.
- Making `/` the landing page (rather than bolting Home onto some other
  path) matches how the mockup was designed and how the menu's "Home"
  label reads — a menu item literally called Home that didn't route to `/`
  would be confusing.

**Consequences:**

- Any bookmarks/links assuming `/` = chat now land on Home instead; the
  in-app CTA "Start chatting" is the replacement path to `/chat`.
- The tech-stack chip list is hand-maintained prose, not generated from
  `CLAUDE.md` or `package.json` — if the stack changes, update
  `tech-stack.tsx` by hand.

---

## "ArXiv RAG Chat Minimal" design import: hamburger nav, source dialog, reference sidebar, ingest dropzone (issue #54)

**Decision:** Ported the visual language and interactions from a Claude
Design mockup (`docs/reference/arxiv-rag-chat-minimal.dc.html`) onto the
existing chat + ingest pages, rather than rebuilding either page from
scratch. Concretely: the always-visible Chat/Ingest nav links became a
hamburger menu with an active-route indicator; source citations became
clickable chips that open a Source dialog; the three-dot typing indicator
became a shimmering "Retrieval agent · searching Qdrant" → "QA agent ·
synthesizing" status line; a collapsible reference sidebar was added to the
chat page; the ingest page's plain button became a dashed dropzone with
per-paper status pills and a success toast; Geist Sans (self-hosted) and
Geist Mono (Google Fonts) now actually load.

**Why:**

- The mockup is a visual/interaction spec, not runnable code — its embedded
  mock JS runtime and demo `PAPERS`/`answerFor()` fixtures were replaced
  with a spec comment before import and were never copied into the app.
  Everything here reads from the real `useChat`/`ingestApi` state.
- Restyling in place (rather than a rewrite) keeps the DI pattern, the
  single `lib/api.ts` fetch seam, and all existing tests' intent intact.

**Consequences / known gaps** (deliberately not faked):

- The real app is unary (`POST /api/chat` returns one buffered response);
  there's no token streaming yet (tracked separately in issue #22). The
  status line is a timed label cycle for the single pending request, not a
  live progress feed.
- The Source dialog's "cosine `<score>`" badge only renders when
  `Source.score` is present. The current `/api/chat` contract strips
  `chunk_id`/`score`/`arxiv_id` before the response reaches the frontend
  (see `app-backend/src/server.ts`'s `narrowSource`) even though the agent
  service computes them — widening that contract is a backend change, out
  of scope for this frontend-only pass.
- The reference sidebar lists only arXiv ids. The design's mockup shows
  per-paper titles, descriptions, and an ingest-status dot, but no backend
  route surfaces that data to the frontend yet (only the flat
  `HARDCODED_ARXIV_IDS` seed list, now shared via `lib/arxiv-ids.ts`).
- The ingest dropzone still triggers the same hardcoded-corpus batch
  ingest call; there's no real drag-and-drop PDF upload behind it. Status
  pills reflect the real call's lifecycle (queued while in flight, then
  ingested/already-indexed from the response), not a simulated per-file
  queued→parsing→ingested progression.

---

## Backend seam: single `askApi` function, stubbed backend (issue #2)

**Decision:** All backend communication goes through one function, `askApi` in
`src/lib/api.ts`, which POSTs to `${VITE_API_URL}/ask` and returns the raw
`Response`. The backend does not exist yet; the UI is built against a stub.

**Why:**

- A single network seam keeps "how we reach the backend" (URL, method, headers,
  error-on-bad-status) separate from "what we do with the response" (streaming,
  state updates). That separation makes the backend swappable and the hook
  testable without a real server.
- Returning the raw `Response` (rather than parsed JSON) lets the caller read the
  streamed body itself, which is what the streaming chat UI needs.

**Consequences:**

- Sending a message currently fails into an error/Retry state by design, because
  no backend answers `/ask`. This is expected until the backend lands.
- The backend base URL is injected at build time via `import.meta.env.VITE_API_URL`,
  defaulting to `http://localhost:8000`.

---

## Scope: chat column only (issue #2)

**Decision:** This build implements the chat column (header, message thread,
composer, empty/error states) and nothing else. Sidebar, relations graph,
citations, attachments, voice, model selector, and theme toggle are deferred.

**Why:**

- Ships a working, reviewable vertical slice of the UI without waiting on the
  full design surface. Keeps the first PR focused and the review tractable.

**Consequences:**

- Deferred components are tracked in the README's "Scope / Future State" section
  and the plan doc under `docs/superpowers/plans/`.
