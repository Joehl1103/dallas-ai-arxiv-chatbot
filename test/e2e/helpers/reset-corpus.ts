// Shared e2e helper: reset the fake agent's corpus back to empty.
//
// The whole e2e suite shares ONE fake-agent process (a single fixed-port
// webServer in playwright.config.ts). Its stateful mode keeps an in-memory
// `papers` array that POST /ingest permanently mutates. Because Playwright
// runs specs in the same process pool, a spec that ingests (chat-golden-path)
// would otherwise leave the corpus populated for specs that require it empty
// (ingest-flow, empty-corpus-chat) — an order-dependent flake that failed CI.
//
// The fake agent exposes a test-only POST /reset (see
// test/integration/helpers/fake-agent.ts) that restores the seed (empty)
// corpus. Every state-dependent spec calls resetCorpus() in a beforeEach so
// it always starts from a known-empty corpus, regardless of run order.

import type { APIRequestContext } from "@playwright/test";

// The fake agent binds this fixed port (mirrors FAKE_AGENT_PORT in
// test/e2e/helpers/serve-fake-agent.ts and playwright.config.ts). Kept in one
// place here so the specs don't each hardcode the number.
const FAKE_AGENT_RESET_URL = "http://localhost:8100/reset";

/**
 * Reset the shared fake agent's corpus to its empty seed state.
 *
 * Uses Playwright's `request` fixture to POST directly to the fake agent
 * (bypassing the frontend/backend), so it works from any spec's beforeEach.
 *
 * @param request - Playwright's APIRequestContext (the `request` fixture).
 */
export async function resetCorpus(request: APIRequestContext): Promise<void> {
  const response = await request.post(FAKE_AGENT_RESET_URL);
  if (!response.ok()) {
    throw new Error(
      `resetCorpus: fake agent /reset returned ${response.status()}`,
    );
  }
}
