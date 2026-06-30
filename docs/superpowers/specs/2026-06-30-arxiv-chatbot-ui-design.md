# ArXiv RAG Chatbot UI — Design Spec

**Issue:** #2
**Date:** 2026-06-30
**Scope:** UI-only chatbot interface. Next.js + TypeScript + Tailwind + shadcn chat components, faithful to the `arxiv.chat` design. Talks to a typed stub `/api/ask` route. Remainder of the application preserved as reference docs.

---

## Goal

Implement just the chatbot interface from the `arxiv.chat` design (dark `#09090b` theme) as a standalone Next.js front-end. No real LLM backend, auth, or persistence — those are deferred and documented as reference. The UI must be production-shaped: it calls a typed stub API route matching the future `POST /ask {query, history, user_id}` contract, so swapping in the real backend later changes only the route's internals.

## Non-Goals

- Real LLM / RAG backend, Qdrant, Ollama, etc. (partner's LLM engine).
- Auth, sessions, message-history persistence, usage metering.
- The graph / dashboard surfaces of the larger app.

These live in `docs/` as reference, not as code.

## Architecture

Four well-bounded units, each independently understandable and testable:

| Unit | Purpose | Depends on |
|---|---|---|
| `ChatPage` (route component) | Layout shell — header, scrollable message area, composer | shadcn chat primitives, `useChat` |
| `useChat` hook | Owns message state + the send loop; POSTs to `/api/ask` and consumes the streamed response | `/api/ask`, `types.ts` |
| `/api/ask` route handler | Typed stub matching `{query, history, user_id}`; streams a mock assistant reply token-by-token | `types.ts` |
| `types.ts` | The HTTP contract types (`AskRequest`, `ChatMessage`, role enum) shared by hook + route | none |

### Data flow (one send)

1. User types in the composer and submits.
2. `useChat` appends the user `ChatMessage` and an optimistic empty assistant `ChatMessage`.
3. `useChat` POSTs `{ query, history, user_id }` to `/api/ask`.
4. The route streams back tokens (mock). `useChat` accumulates tokens onto the assistant message; the UI re-renders live.
5. On stream completion the assistant message is final. On failure it enters an error state with a retry affordance.

### The swap-in seam

`/api/ask` is the single boundary. Its **request/response contract** (`types.ts`) is fixed and production-shaped. Its **internals** are a mock. Replacing the mock with a real call to the partner's FastAPI `POST /ask` is a change confined to the route handler.

## Visual source

The faithful design source is the `ArXiv RAG Chat.html` page in the user's claude.ai/design project. Pull it via the DesignSync MCP (after `/design-login` → `list_projects` → `get_file`) and match colors, spacing, and typography. The local bundled HTML in the repo root is the same design but minified/obfuscated — use the MCP source where available, fall back to the bundle if needed. shadcn's chat components (`Conversation`, `Message`, `PromptInput`, etc.) provide the structure; the design dictates the skin.

## Error handling

- Empty / whitespace-only input → submit disabled.
- `/api/ask` non-OK response or network failure → the assistant message renders an inline error state with a **Retry** action that re-sends the same query.
- Stream interrupted mid-flight → same error state; partial text is preserved.

## Testing

Per the project testing rules (TDD, tests first):

- **Unit (Vitest):** `useChat` — sending appends user + assistant messages; streamed tokens accumulate in order; error path sets the error state and preserves partial text. `/api/ask` — response shape and streaming behavior of the stub.
- **Manual / live:** chat page verified in-browser via the Chrome extension (type a message, watch it stream, trigger an error, check the `/api/ask` call in the Network tab).

## File layout (inside the worktree)

```
frontend/
  app/
    page.tsx            # ChatPage
    api/ask/route.ts    # typed stub streaming route
    layout.tsx, globals.css
  components/
    chat/               # shadcn chat components + any thin wrappers
  hooks/
    use-chat.ts
  lib/
    types.ts            # AskRequest, ChatMessage, role enum
  (vitest config, tests colocated)
docs/                   # architecture, app-developer role, original RAG plan + README (UI-only scope note)
```

## Git workflow

- Branch: `feature/2-arxiv-chatbot-ui`, worktree `.worktrees/issue-2`.
- `.gitignore` added (security rules: `.env`, `csv`, `xlsx`, `.worktrees/`, plus standard Node/Next ignores).
- One PR tied to issue #2.
