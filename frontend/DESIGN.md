# Design Decisions — arxiv.chat Frontend

A running log of the design decisions behind this frontend. Each entry records
**what** was decided, **why**, and any **consequences** worth remembering. Append
new decisions at the top so the most recent context is easy to find.

The goal of this document is to answer "why is it built this way?" for a future
reader (including future us) without having to reverse-engineer it from the code.

---

## Code style: Prettier with semicolons (2026-07-01)

**Decision:** Formatting is owned by Prettier (`.prettierrc.json`), not by a
linter. Style is: semicolons required, double quotes, trailing commas.

**Why:**

- The project already uses **oxlint** for code-quality rules. Adding ESLint on
  top would mean two linters that can disagree — extra config and dependencies
  for no real gain. The industry-standard split is: a linter finds bugs, a
  formatter owns whitespace/semicolons. So Prettier handles style, oxlint keeps
  handling rules like `react/rules-of-hooks`.
- Semicolons were chosen over the earlier no-semicolon style to avoid a class of
  automatic-semicolon-insertion (ASI) edge cases and to match the more common
  industry convention.

**Consequences:**

- All existing source was reformatted in one pass — expect a large but purely
  mechanical diff in that commit.
- `npm run format` writes changes; `npm run format:check` verifies without
  writing (intended for CI).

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
