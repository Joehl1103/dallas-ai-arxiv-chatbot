// E2E spec: guards the #86 empty-corpus chat hint end-to-end.
//
// Note: an earlier draft of the e2e plan (see docs/superpowers/specs/
// 2026-07-17-e2e-test-layer-design.md) scoped a "gated chat" spec instead
// (empty corpus redirects/locks /chat entirely). That feature (#97) is not
// merged to master, so there is no real behavior to guard yet. This spec
// replaces it with a check on what #86 actually shipped: asking a question
// against an empty corpus does NOT silently fail or render a fabricated
// answer — it surfaces a clear, user-facing hint inline in the chat.
//
// The fake agent this suite boots (test/e2e/helpers/serve-fake-agent.ts)
// starts in stateful mode with seedIndexed: false, i.e. nothing indexed.
// That means POST /ask returns the fake agent's empty-corpus 409, which the
// real backend translates into a friendly message, which the real frontend
// renders as an error bubble on the assistant's turn (see
// app-frontend/src/hooks/use-chat.ts and chat-page/index.tsx). This spec
// deliberately does NOT ingest anything — ingesting would defeat the point.

import { test, expect } from "@playwright/test";
import { resetCorpus } from "./helpers/reset-corpus";

// The e2e suite shares ONE stateful fake-agent process, and other specs
// (chat-golden-path, ingest-flow) ingest into it. This spec's whole point is
// an EMPTY corpus, so reset before each test to guarantee that regardless of
// which specs ran first.
test.beforeEach(async ({ request }) => {
  await resetCorpus(request);
});

// The exact hint text the backend sends back on an empty-corpus 409. This
// string is also asserted in app-frontend/src/hooks/use-chat.test.ts and
// app-frontend/src/components/chat-page/chat-page.test.tsx — keeping the
// wording identical here means all three layers guard the same contract.
const EMPTY_CORPUS_HINT =
  "No papers are ingested yet. Ingest the corpus on the Sources page before asking questions.";

// A snippet of the fake agent's canned "real answer" text. If this ever
// shows up in the chat, the empty-corpus guard has failed open — the app
// answered from a corpus it should have refused to query.
const CANNED_ANSWER_SNIPPET =
  "Dense passage retrieval replaces sparse retrieval";

test("asking a question against an empty corpus shows the ingest-first hint, not an answer", async ({
  page,
}) => {
  // Navigate straight to /chat. No ingest step — the corpus starts empty
  // because the fake agent boots with seedIndexed: false.
  await page.goto("/chat");

  // Type a question into the composer (the <textarea role="textbox">).
  const composer = page.getByRole("textbox");
  await composer.fill("What is dense passage retrieval?");

  // Submit via the send button rather than Enter, matching how a mouse user
  // would drive the composer.
  const sendButton = page.getByRole("button", { name: "Send message" });
  await sendButton.click();

  // The backend's 409 becomes an inline error bubble carrying this exact
  // hint text — assert it renders for real, not just in a unit-test mock.
  const hint = page.getByText(EMPTY_CORPUS_HINT);
  await expect(hint).toBeVisible();

  // And prove the failure is closed, not open: no fabricated answer bubble
  // should appear alongside (or instead of) the hint.
  const cannedAnswer = page.getByText(CANNED_ANSWER_SNIPPET);
  await expect(cannedAnswer).not.toBeVisible();
});
