// E2E spec: guards the #97 chat gate end-to-end.
//
// History: an earlier version of this spec guarded the #86 inline hint —
// asking a question against an empty corpus rendered an "ingest first" error
// bubble in the chat. That was the right guard while /chat was reachable with
// an empty corpus. Chat gating (#97, merged via PR #104) changed the
// behavior: ChatGate now REDIRECTS an empty-corpus visit to /sources before
// the composer ever renders, so the inline-hint path can no longer be reached
// by navigation (it survives only as a unit-tested race guard in
// app-frontend/src/hooks/use-chat.ts). This spec now guards what a real
// user actually experiences: chat is locked until something is ingested.
//
// The fake agent this suite boots (test/e2e/helpers/serve-fake-agent.ts)
// starts in stateful mode with seedIndexed: false, i.e. nothing indexed —
// exactly the state the gate exists for. This spec deliberately does NOT
// ingest anything; ingesting would defeat the point.

import { test, expect } from "@playwright/test";
import { resetCorpus } from "./helpers/reset-corpus";

// The e2e suite shares ONE stateful fake-agent process, and other specs
// (chat-golden-path, ingest-flow) ingest into it. This spec's whole point is
// an EMPTY corpus, so reset before each test to guarantee that regardless of
// which specs ran first.
test.beforeEach(async ({ request }) => {
  await resetCorpus(request);
});

test("visiting /chat with an empty corpus redirects to Sources with the locked banner", async ({
  page,
}) => {
  // Navigate straight to /chat with nothing ingested. ChatGate waits for the
  // corpus fetch to resolve, sees hasCorpus === false, and issues
  // <Navigate to="/sources" replace /> — the user lands on Sources, not chat.
  await page.goto("/chat");

  // Assert the redirect actually happened. toHaveURL auto-retries, covering
  // ChatGate's brief "Loading…" state while the corpus fetch is in flight.
  await expect(page).toHaveURL(/\/sources$/);

  // The Sources page explains WHY the user was bounced: the GateBanner
  // (sources-page/gate-banner.tsx, role="note" aria-label "Chat is locked")
  // renders while the corpus is empty.
  const gateBanner = page.getByRole("note", { name: "Chat is locked" });
  await expect(gateBanner).toBeVisible();

  // And prove the gate is closed for real: no chat composer anywhere on the
  // page — the user cannot type a question into an empty corpus.
  const composer = page.getByPlaceholder("Ask about your papers…");
  await expect(composer).not.toBeVisible();
});
