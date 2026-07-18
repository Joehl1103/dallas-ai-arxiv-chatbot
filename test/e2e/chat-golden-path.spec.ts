// E2E golden-path spec: the one journey that has to keep working no matter
// what else changes in the app — a user asks a question about the corpus and
// gets back an answer that cites its sources. This is THE core value the
// whole product exists to deliver, so it gets its own dedicated spec rather
// than being folded into the harness smoke test.
//
// The stateful fake agent (test/e2e/helpers/serve-fake-agent.ts) starts with
// an EMPTY corpus (seedIndexed: false), so POST /ask would 409 with the
// empty-corpus hint if we asked immediately. We have to ingest first — which
// conveniently also exercises the real "populate the corpus" user path
// instead of us reaching around it.

import { test, expect } from "@playwright/test";
import { resetCorpus } from "./helpers/reset-corpus";

// The e2e suite shares ONE stateful fake-agent process. This spec asserts the
// empty state first ("No papers ingested yet.") before ingesting, so reset to
// an empty corpus before each test so a prior spec's ingest can't leak in.
test.beforeEach(async ({ request }) => {
  await resetCorpus(request);
});

test("ask a question after ingesting and see an answer with a cited source", async ({
  page,
}) => {
  // Step 1: populate the corpus from the Sources page. Before ingesting, the
  // page shows the empty-corpus message; the fake agent's POST /ingest (empty
  // body) flips both of its seed papers to indexed.
  await page.goto("/sources");

  const emptyMessage = page.getByText("No papers ingested yet.");
  await expect(emptyMessage).toBeVisible();

  const ingestButton = page.getByRole("button", { name: "Ingest corpus" });
  await ingestButton.click();

  // Ingestion is async (POST /ingest, then a refetch of GET /api/corpus), so
  // wait for a real paper title to render rather than a fixed timeout — this
  // is the signal that the corpus is now populated.
  const dprTitleOnSourcesPage = page.getByText(
    "Dense Passage Retrieval for Open-Domain Question Answering",
  );
  await expect(dprTitleOnSourcesPage).toBeVisible();

  // Step 2: move to the chat page and ask a question. With the corpus
  // populated, the fake agent's POST /ask now returns the canned DPR answer
  // instead of the empty-corpus 409.
  await page.goto("/chat");

  const composer = page.getByPlaceholder("Ask about your papers…");
  await composer.fill("What is dense passage retrieval?");

  const sendButton = page.getByRole("button", { name: "Send message" });
  await sendButton.click();

  // Step 3: assert the answer renders. The assistant bubble replaces the
  // typing indicator with this exact canned text once the fake agent
  // responds — this is the "did the whole request/response round-trip
  // actually work" check.
  const answerText = page.getByText(
    "Dense passage retrieval replaces sparse retrieval with dense embeddings",
  );
  await expect(answerText).toBeVisible();

  // Step 4: assert a source is visible. The answer's inline "[1]" marker
  // renders as a citation chip (AnswerText/CitationChip, aria-label
  // "Open source 1") — this is visible immediately, unlike the Sources list
  // beneath it, which starts collapsed (issue #67) until the user clicks
  // "Show". Asserting the chip proves the answer actually carried source
  // metadata, not just plain text.
  const citationChip = page.getByRole("button", { name: "Open source 1" });
  await expect(citationChip).toBeVisible();

  // Step 5: expand the Sources section and confirm the cited paper's title
  // is listed there too — belt-and-suspenders proof that the full source
  // (not just a bare citation number) made it through the contract.
  //
  // The chat page's reference sidebar (chat-page/reference-sidebar) ALSO
  // shows the DPR title once it's ingested, so a plain getByText match is
  // ambiguous (strict-mode violation). Scope to the row's own button
  // (source-item.tsx renders the source as a clickable <button>) to target
  // the Sources-section row specifically, not the sidebar.
  const sourcesToggle = page.getByRole("button", { name: /Sources.*1.*Show/ });
  await sourcesToggle.click();

  const dprSourceRow = page.getByRole("button", {
    name: /Dense Passage Retrieval for Open-Domain Question Answering/,
  });
  await expect(dprSourceRow).toBeVisible();
});
