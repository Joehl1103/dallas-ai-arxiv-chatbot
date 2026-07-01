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
