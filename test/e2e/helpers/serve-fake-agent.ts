// Runnable entry point: boots the shared stateful fake agent on a FIXED port
// and keeps the process alive, so Playwright's `webServer` config can spawn
// it as one of the three processes the e2e stack needs (see
// playwright.config.ts at the repo root).
//
// This is deliberately a thin wrapper — the actual fake-agent logic (canned
// vs. stateful responses) lives in test/integration/helpers/fake-agent.ts,
// the single source of truth shared by both the integration and e2e suites.
// Run directly via tsx: `tsx test/e2e/helpers/serve-fake-agent.ts`.

import { startFakeAgent } from "../../integration/helpers/fake-agent";

// Fixed port so playwright.config.ts's webServer entries (which reference
// this port both here and when injecting AGENT_SERVICE_URL into the
// backend) can agree on an address before any process has started.
const FAKE_AGENT_PORT = 8100;

async function main() {
  // Stateful mode, starting from an EMPTY corpus (seedIndexed: false) — the
  // e2e specs need to drive a real "nothing ingested yet" -> "ingest" ->
  // "populated" journey (ingest-flow spec), and the empty-corpus chat hint
  // spec needs /ask to 409 until something has been ingested.
  const fakeAgent = await startFakeAgent({
    stateful: true,
    seedIndexed: false,
    port: FAKE_AGENT_PORT,
  });

  console.log(`[fake-agent] listening on ${fakeAgent.baseUrl}`);

  // Playwright's webServer manages this process's lifecycle (it sends
  // SIGTERM when the run ends); we just need to keep the event loop alive
  // and stop cleanly if asked.
  function shutdown() {
    fakeAgent
      .stop()
      .then(function onStopped() {
        process.exit(0);
      })
      .catch(function onStopError(error) {
        // If stop() rejects (e.g. server.close reports an error) we must still
        // exit — otherwise the event loop stays alive and Playwright's
  function shutdown() {
    fakeAgent.stop().then(function onStopped() {
      process.exit(0);
    }).catch(function onStopError(error) {
      console.error("[fake-agent] error during shutdown:", error);
      process.exit(1);
    });
  }
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

main().catch(function onError(error) {
  console.error("[fake-agent] failed to start:", error);
  process.exit(1);
});
