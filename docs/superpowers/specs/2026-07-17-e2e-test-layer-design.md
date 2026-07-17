# E2E Test Layer — Design

**Issue:** [#88](https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/88) — Add Playwright E2E test layer + first spec guarding the ingest flow end-to-end
**Date:** 2026-07-17

## Problem

The project has three test layers — unit (Testing Library + jsdom), backend
(supertest), and cross-service integration (real backend subprocess + fake
agent over HTTP) — but no layer that drives the **real browser** through a
**user journey**. This blind spot let `ingestApi()` ship unreachable (#86):
every unit test was green because units passed in isolation, yet nothing
asserted "a user can navigate to ingestion and it works."

This spec adds a fourth layer — **E2E** — that boots the real frontend and
real backend, drives them through a real browser, and asserts the user can
complete the critical journeys.

## Scope

- **In:** Playwright infra at repo root, a stateful fake agent, three specs
  (ingest flow, chat golden path, empty-corpus chat hint), a CI job, docs.
- **Out:** Cross-browser matrix (Chromium only for now), the real
  agent-service / Ollama / Qdrant (faked), and any journey that depends on
  unmerged features (e.g. chat gating #97 is NOT on master, so it is not
  covered here).

## Architecture

### Stack under test

The E2E layer runs the **real** frontend and **real** backend, with only the
agent service faked — matching issue #88's AC ("boots the frontend + backend
against a fake/seeded agent, no live credentials or network").

```
Playwright (Chromium)
      │  drives the browser like a user
      ▼
real frontend  ──VITE_API_URL──▶  real backend  ──AGENT_SERVICE_URL──▶  stateful fake agent
(vite preview)                    (node subprocess)                     (in-process http server)
```

Nothing reaches Ollama, Qdrant, or the arXiv API. The fake agent is the only
thing standing in for a real service, and it is fully in-process and
deterministic.

### Where it lives

Repo root, mirroring `test/integration/`:

```
playwright.config.ts        # root config, Chromium-only, webServer boots the stack
test/e2e/
  helpers/
    fake-agent.ts           # re-exports / thin wrapper over the shared stateful fake agent
  ingest-flow.spec.ts       # Issue B
  chat-golden-path.spec.ts  # Issue C
  empty-corpus-chat.spec.ts # Issue D
```

Root `package.json` gains `"test:e2e": "playwright test"`.

Rationale: the suite genuinely spans frontend + backend + a repo-level fake
agent, so rooting it at the repo (not inside `app-frontend/`) is the correct
conceptual home and matches the existing integration layer.

### The stateful fake agent

The existing `test/integration/helpers/fake-agent.ts` serves canned,
non-mutating `/ask`, `/ingest`, and `/corpus` responses. To drive the real
**empty → ingest → populated** journey truthfully, the fake agent becomes
**stateful**:

- `GET /corpus` returns papers that start **unindexed** (`indexed: false`).
- `POST /ingest` flips the requested papers to `indexed: true` and records
  the request.
- A follow-up `GET /corpus` reflects the change.
- `POST /ask` returns the canned answer when the corpus has ≥1 indexed paper,
  and the empty-corpus 4xx/hint shape when nothing is indexed (so the chat
  hint spec can assert the real "No papers are ingested yet…" message).

The refactor keeps a **single source of truth**. The existing integration
suite keeps its current behavior via an option (e.g. a `seedIndexed: true`
mode, or by seeding the store already-indexed) so `npm run test:integration`
stays green. No duplicated mock.

### Boot wiring (Playwright `webServer`)

Playwright's `webServer` config starts the processes the suite needs and
waits for the frontend to be reachable before running specs. Three processes:

1. **Fake agent** — started on a fixed port (E2E-local), stateful mode.
2. **Backend** — the real backend subprocess with `PORT` and
   `AGENT_SERVICE_URL` (pointed at the fake agent) injected. Reuses the
   pattern from `test/integration/helpers/backend.ts`.
3. **Frontend** — `vite preview` serving the real production build, with
   `VITE_API_URL` pointed at the backend. `vite preview` (not `vite dev`) is
   deliberate: it exercises the real `tsc -b && vite build` output, closest to
   what ships.

Playwright waits on the frontend URL, then runs specs against it. Killing any
process fails the suite fast.

## The three specs

| Spec | Journey | Guards |
|------|---------|--------|
| **Ingest flow** (B) | open app → nav to Sources → assert empty state → click "Ingest corpus" → papers appear | The #88 must-have; the #86 unreachable-`ingestApi()` regression. Fails if the button is removed or the flow breaks. |
| **Chat golden path** (C) | seeded/ingested corpus → nav to Chat → type question → submit → answer bubble + ≥1 source render | The core value path. Fails if the answer or sources don't render. |
| **Empty-corpus chat hint** (D) | empty corpus → nav to Chat → ask → inline "No papers are ingested yet…" hint appears (not an answer) | The #86 empty-corpus clear-message behavior that shipped to master. Fails if the hint stops surfacing. |

**Note:** an earlier draft included a "gated chat" spec (empty corpus
redirects/locks `/chat`). That feature (#97) is **not merged to master**, so
it has no behavior to guard. It was replaced by the empty-corpus chat hint
spec, which guards a real, merged flow.

## CI

A new `e2e` job in `.github/workflows/ci.yml`, gating PRs:

- Checkout, setup-node.
- Install root + backend + frontend deps.
- `npx playwright install --with-deps chromium`.
- `npm run test:e2e` (which boots the stack via `webServer` and runs the
  specs).

Hermetic — no Ollama, Qdrant, arXiv, or credentials, consistent with every
other CI job.

## Docs

- `README.md` — document the four-layer test pyramid and `npm run test:e2e`.
- `CLAUDE.md` — add the E2E layer to the "Test layers" section.

## Delivery plan

- **Integration branch** `integration/88-e2e-layer` off master.
- Each sub-issue (A infra, B/C/D specs) branches off the integration branch,
  passes **local CI**, and merges back into the integration branch.
- Only the integration branch is pushed → PR into master.

Sub-issues:

- **A** — Playwright infra (config, stateful fake-agent refactor, webServer,
  smoke spec, CI job, docs).
- **B** — ingest flow spec.
- **C** — chat golden path spec.
- **D** — empty-corpus chat hint spec.

## Testing / verification

- `npm run test:e2e` passes locally (all specs green against the booted
  stack).
- `npm run test:integration` still green after the fake-agent refactor.
- Removing the ingest button turns spec B red (regression-guard proof).
- CI `e2e` job appears and gates PRs.
