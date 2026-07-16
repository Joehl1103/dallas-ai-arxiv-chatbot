# Issue #86 — Empty-corpus UX

Branch: `feature/86-empty-corpus-ux` · Worktree: `.worktrees/issue-86-empty-corpus-ux`
GitHub: https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/86

## Problem

Before ingestion the app misleads the user:
1. Sources page lists the hardcoded seed set as if present (ignores the `indexed`
   flag on `/corpus` rows). No frontend control to trigger ingestion.
2. Chat 500s on an empty collection (`ValueError: Collection papers not found`
   in `search_chunks`) instead of a clear message.

## Decisions (from Joseph)

- Sources page: **filter to `indexed === true` only** (empty state before ingest).
- Ingest: **single "Ingest corpus" button** on the Sources page (default seed set).
- Chat error: **distinct "no papers ingested" message**, not the generic 502.

## Stages (one commit each, TDD)

- **Stage A — Agent-service.** Detect missing/empty Qdrant collection in the
  retrieval path; raise a distinct `EmptyCorpusError`. `POST /ask` maps it to
  **HTTP 409** (distinct from the 502 "agent skipped RAG" case). Pytest first.
- **Stage B — Backend.** `agent-client.ts` recognizes the 409 as a distinct
  `AgentServiceError` variant; the chat route returns a clear
  "No papers are ingested yet — ingest the corpus first on the Sources page."
  message. Supertest first.
- **Stage C — Frontend sources page.** Filter `useCorpus` rows to
  `indexed === true`; add an "Ingest corpus" button (existing `ingestApi()`,
  in-progress state, refetch on success, visible error). Vitest first.
- **Stage D — Verify.** `npm test` (frontend + backend), `make test`
  (agent-service), `npm run test:integration`, `tsc`, `vite build`, and live
  browser verification (claude-in-chrome).

## Contract note

New error shape end-to-end: agent 409 → backend maps to chat message. This is a
*new* signal, not a fallback — no dead-compat branches for the old 500 path.
