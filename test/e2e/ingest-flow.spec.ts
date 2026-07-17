// E2E ingest-flow spec (issue #99, sub-issue of #88).
//
// Guards the golden path a real user takes to populate the corpus: open the
// Sources page while nothing is ingested, click "Ingest corpus", and see the
// seeded papers appear. This is the #88 must-have journey, and it is also a
// direct regression guard for #86 — that bug shipped because `ingestApi()`
// was unreachable from the UI (the button called a function that didn't
// exist), yet every unit test stayed green because units only ever passed
// in isolation. Nothing below the browser level would have caught that; this
// spec drives the real button click through the real fetch call.
//
// The stack under test is the real frontend + real backend, with only the
// agent service faked (see playwright.config.ts). The fake agent runs in
// STATEFUL mode (test/e2e/helpers/serve-fake-agent.ts) starting from an
// EMPTY corpus, so GET /corpus truthfully reports both seed papers as
// unindexed until this spec's POST /ingest actually flips them — the
// empty -> ingest -> populated journey is genuine, not canned.

import { test, expect } from "@playwright/test";
import { resetCorpus } from "./helpers/reset-corpus";

// The e2e suite shares ONE stateful fake-agent process, and other specs
// (chat-golden-path) ingest into it. Reset to an empty corpus before each
// test so the "before" half of this journey is genuinely empty regardless of
// which specs ran first.
test.beforeEach(async ({ request }) => {
  await resetCorpus(request);
});

test("empty corpus becomes populated after clicking Ingest corpus", async ({
  page,
}) => {
  // Go straight to the Sources page. A direct goto is simpler than clicking
  // through the nav and exercises the same route the nav link points at.
  await page.goto("/sources");

  // Step 1: assert the true empty state. The fake agent starts with
  // seedIndexed: false, so SourcesPage's ingestedPapers filter should be
  // empty and the "No papers ingested yet." message (sources-page/index.tsx)
  // should be the only thing on screen — neither seed paper title should
  // appear yet. Asserting this first proves the "before" half of the
  // journey, not just the "after".
  const emptyStateMessage = page.getByText("No papers ingested yet.");
  await expect(emptyStateMessage).toBeVisible();

  const densePassageTitle = page.getByText(
    "Dense Passage Retrieval for Open-Domain Question Answering",
  );
  await expect(densePassageTitle).not.toBeVisible();

  // Step 2: click the real "Ingest corpus" button. This is the exact button
  // that was unreachable in #86 — if ingest-button.tsx stops calling
  // ingestApi(), or the button's accessible name changes, this click either
  // does nothing or fails to find the button, and the spec goes red.
  const ingestButton = page.getByRole("button", { name: "Ingest corpus" });
  await ingestButton.click();

  // Step 3: assert the "after" half of the journey. Once POST /ingest
  // resolves, ingest-button.tsx calls onIngested (SourcesPage's refetch),
  // which re-fetches /api/corpus and re-renders SourceList with the now-
  // indexed papers. toBeVisible() auto-waits/auto-retries, so this also
  // covers the in-flight "Ingesting…" period without a manual sleep.
  await expect(densePassageTitle).toBeVisible();

  // The empty-state message should have gone away now that a paper exists.
  await expect(emptyStateMessage).not.toBeVisible();
});
