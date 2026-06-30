# ArXiv RAG Chatbot UI — Design Spec

**Issue:** #2
**Date:** 2026-06-30
**Scope:** UI-only chatbot interface. **Vite + React + TypeScript** SPA, Tailwind + shadcn chat components, faithful to the `arxiv.chat` design. Calls a backend `POST /ask` endpoint that does not exist yet. Remainder of the application preserved as reference docs.

---

## Goal

Implement just the chatbot interface from the `arxiv.chat` design (dark `#09090b` theme) as a standalone **Vite + React + TypeScript single-page app**. No server runtime, no real LLM backend, no auth, no persistence — those are deferred and documented as reference. The chat performs a real `fetch` to a configurable backend URL shaped to the future `POST /ask {query, history, user_id}` contract. Because that endpoint does not exist yet, sends fail and the UI shows its error/retry state. Wiring in the real backend later means pointing `VITE_API_URL` at it — no code change to the contract.

## Non-Goals

- Real LLM / RAG backend, Qdrant, Ollama, etc. (partner's LLM engine).
- Any server runtime of our own (no Next.js, no API routes). This is a pure front-end build.
- A client-side mock of the backend. Sends hit the real (not-yet-existing) endpoint and fail honestly.
- Auth, sessions, message-history persistence, usage metering.
- The graph / dashboard surfaces of the larger app.

These live in `docs/` as reference, not as code.

## Architecture

A pure client SPA. Three well-bounded units, each independently understandable and testable:

| Unit | Purpose | Depends on |
|---|---|---|
| `ChatPage` (root component) | Layout shell — header, scrollable message area, composer | shadcn chat primitives, `useChat` |
| `useChat` hook | Owns message state + the send loop; `fetch`es the backend and consumes the streamed response | `askApi`, `types.ts` |
| `askApi` (`lib/api.ts`) | Single network seam: builds the `AskRequest`, POSTs to `VITE_API_URL` + `/ask`, returns the response stream | `types.ts` |
| `types.ts` | The HTTP contract types (`AskRequest`, `ChatMessage`, role enum) shared by hook + api | none |

### Data flow (one send)

1. User types in the composer and submits.
2. `useChat` appends the user `ChatMessage` and an optimistic empty assistant `ChatMessage`.
3. `useChat` calls `askApi({ query, history, user_id })`, which POSTs to `${VITE_API_URL}/ask`.
4. On a successful streamed response, `useChat` accumulates tokens onto the assistant message; the UI re-renders live.
5. Because the endpoint does not exist yet, the fetch fails (network/connection error or non-OK). The assistant message enters an error state with a **Retry** action.

### The swap-in seam

`askApi` is the single network boundary. Its **request/response contract** (`types.ts`) is fixed and production-shaped. The backend URL is read from `VITE_API_URL`. Wiring in the real partner FastAPI `POST /ask` is purely a configuration change (set the env var) — no change to component or hook code.

## Visual source

The faithful design source is the `ArXiv RAG Chat.html` page in the user's claude.ai/design project. Pull it via the DesignSync MCP (after `/design-login` → `list_projects` → `get_file`) and match colors, spacing, and typography. The local bundled HTML in the repo root is the same design but minified/obfuscated — use the MCP source where available, fall back to the bundle if needed. shadcn's chat components (`MessageScroller`, `Message`, `Bubble`) provide the structure; the design dictates the skin.

## Error handling

- Empty / whitespace-only input → submit disabled.
- Backend fetch fails (no endpoint yet → connection refused / non-OK / network error) → the assistant message renders an inline error state with a **Retry** action that re-sends the same query.
- Stream interrupted mid-flight → same error state; any partial text already received is preserved.

## Testing

Per the project testing rules (TDD, tests first):

- **Unit (Vitest):** `useChat` — sending appends user + assistant messages; streamed tokens accumulate in order; error path sets the error state and preserves partial text. `askApi` — builds the correct request body and URL; surfaces non-OK and network errors as throwable failures.
- **Manual / live:** chat page verified in-browser via the Chrome extension (type a message, watch it fail into the error/retry state, confirm the outbound POST to `/ask` in the Network tab).

## File layout (inside the worktree)

```
frontend/
  index.html
  vite.config.ts
  src/
    main.tsx              # React entry
    App.tsx               # mounts ChatPage
    components/
      chat-page.tsx       # ChatPage layout shell
      ui/                 # shadcn components (message-scroller, message, bubble, button, input, ...)
    hooks/
      use-chat.ts
    lib/
      api.ts              # askApi — the network seam
      types.ts            # AskRequest, ChatMessage, role enum
      utils.ts            # shadcn cn() helper
    index.css             # Tailwind + design tokens
  (vitest config + tests colocated under src/**/__tests__ or *.test.ts)
docs/                     # architecture, app-developer role, original RAG plan + README (UI-only scope note)
```

## Git workflow

- Branch: `feature/2-arxiv-chatbot-ui`, worktree `.worktrees/issue-2`.
- `.gitignore` added (security rules: `.env`, `csv`, `xlsx`, `.worktrees/`, plus standard Node ignores).
- One PR tied to issue #2.
