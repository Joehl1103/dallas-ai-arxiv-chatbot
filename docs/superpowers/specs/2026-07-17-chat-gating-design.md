# Chat gating — empty-corpus gate (issue #97)

Follow-up to #86 (PR #90). Ports the **"ArXiv RAG Chat Gated"** Claude Design
mockup's *behavior* — not just its look — onto the real routed app: chat is
**locked** until the corpus contains at least one ingested paper.

## Context

- #86 (PR #90, branch `feature/86-empty-corpus-ux`) already makes the empty
  state honest: the Sources page filters to `indexed === true` papers, adds an
  in-app **Ingest** button (`sources-page/ingest-button.tsx`), and gives a
  clear empty-corpus chat message. **This work branches off #86** because it
  builds directly on that button and the `indexed` filtering — neither is on
  `master` yet.
- This is a **frontend-only** feature. The gate signal already exists:
  `GET /api/corpus` returns each paper's real `indexed` boolean, surfaced by
  `useCorpus`. So `hasCorpus = papers.some(p => p.indexed)`. No backend change.

## Goal

With an empty corpus, a user cannot reach chat and is told why; ingesting one
paper unlocks it, confirmed with a toast.

## Components

### 1. `useCorpus` — expose `hasCorpus`

Add one derived boolean to the hook's return value:

```ts
const hasCorpus = papers.some((paper) => paper.indexed === true);
```

`hasCorpus` is the single source of truth for the gate. Every other piece
reads it (via `useCorpus`), so there is no second definition of "is the corpus
populated" to drift out of sync. `isLoading` is already exposed and is what the
route guard waits on.

### 2. Route guard — `ChatGate`

A small wrapper mounted at `/chat` in `App.tsx` instead of `<ChatPage/>`
directly:

- `isLoading` → render a minimal centered loading state (no chat chrome). This
  is the "wait, then decide" behavior: an empty-corpus user never sees a flash
  of the chat UI before being redirected.
- resolved + `hasCorpus` → render `<ChatPage/>`.
- resolved + `!hasCorpus` → `<Navigate to="/sources" replace/>` (replace so the
  back button doesn't bounce them back into a locked route).

`ChatGate` owns no state of its own beyond what `useCorpus` gives it. It is the
only place that couples routing to corpus state.

### 3. `AppNav` — locked Chat item

`AppNav` reads `useCorpus().hasCorpus`. For the "Chat" menu item only:

- `!hasCorpus`: render a locked affordance (a lock glyph + a small "locked"
  badge, matching the mockup's menu). Clicking it does **not** navigate —
  instead it calls `useToast().show("Ingest at least one paper to start
  chatting")` and closes the menu.
- `hasCorpus`: behaves exactly as today (navigates to `/chat`).

Home and Sources items are unaffected.

### 4. Sources page — gate banner + unlock toast

- **Gate banner:** a new `GateBanner` sub-component ("🔒 Chat is locked — your
  corpus is empty. Ingest at least one paper below and the assistant unlocks
  automatically."). Rendered by `SourcesPage` only while `!hasCorpus`; it
  disappears once a paper is indexed. Read from `useCorpus`.
- **Unlock toast:** when `IngestButton`'s existing `onIngested` refetch flips
  `hasCorpus` from `false` to `true` for the first time, show
  `"Corpus ready · chat unlocked"`. Detected in `SourcesPage` by comparing the
  previous `hasCorpus` value (a `useRef`) against the current one after a
  refetch — a false→true transition fires the toast exactly once.

### 5. Shared toast — `ToastProvider` / `useToast`

Today `ui/toast.tsx` is a dumb presentational component; the parent owns mount
+ dismiss. To let both `AppNav` and `SourcesPage` fire toasts, add a
`ToastProvider` context (mirroring `theme.tsx`'s `ThemeProvider`):

- `ToastProvider` holds the current message in state, renders the mounted
  `<Toast>` when a message is set, and clears it on dismiss.
- `useToast()` returns `{ show(message: string): void }`.
- Mounted in `main.tsx` inside `ThemeProvider`, wrapping `<App/>`, so every
  route can call `useToast()`.

The existing `Toast` presentational component is reused unchanged as the
provider's render output.

## Data flow

```
GET /api/corpus ─► useCorpus ─► { papers, isLoading, hasCorpus, refetch }
                                   │
        ┌──────────────────────────┼───────────────────────────┐
        ▼                          ▼                           ▼
   ChatGate (/chat)          AppNav (Chat item)          SourcesPage
   loading→wait              locked → toast              GateBanner (!hasCorpus)
   hasCorpus→ChatPage        else → navigate             IngestButton.onIngested
   else→/sources                                          → refetch → false→true
                                                          → unlock toast
```

## Error handling

- `useCorpus` error state is unchanged. If the corpus fetch errors, `hasCorpus`
  is `false` (no indexed papers known), so chat stays locked — the safe default.
  The Sources page already surfaces the fetch error separately.
- `IngestButton` already handles its own ingest errors inline; this feature
  does not change that path.

## Testing (TDD, frontend)

- `useCorpus`: `hasCorpus` is `false` for empty/all-unindexed, `true` once a
  paper is `indexed`.
- `ChatGate`: empty corpus redirects to `/sources`; populated renders chat;
  loading shows the loading state (no redirect, no chat chrome).
- `AppNav`: Chat item locked + toast (no navigation) when empty; navigates when
  populated.
- `SourcesPage`: gate banner present when empty, absent when populated; unlock
  toast fires on the false→true ingest transition and not on subsequent ingests.
- `ToastProvider`/`useToast`: `show()` mounts the toast; dismiss clears it.
- Existing suites stay green: `npm test`, `tsc`, `vite build`,
  `npm run test:integration`.

## Out of scope

- Backend / agent-service changes (none needed).
- The ingest button and `indexed` filtering (already shipped in #86 / PR #90).
- Visual/layout re-port of unrelated screens (that is #73).
