// Repo-level integration test for the ingest proxy contract.
//
// Runs the REAL backend as a subprocess pointed at a fake agent service, and
// asserts POST /api/ingest forwards to the agent's /ingest and returns the
// agent's pipeline summary verbatim.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startBackend, type RunningBackend } from "./helpers/backend";
import {
  startFakeAgent,
  FAKE_INGEST_RESULT,
  type RunningFakeAgent,
} from "./helpers/fake-agent";

// A different non-default port from chat-contract.test.ts, so the suites
// never clash even if vitest runs files in parallel.
const TEST_PORT = 4124;

describe("ingest contract (repo integration)", () => {
  let fakeAgent: RunningFakeAgent;
  let backend: RunningBackend;

  beforeAll(async () => {
    fakeAgent = await startFakeAgent();
    backend = await startBackend(TEST_PORT, { AGENT_SERVICE_URL: fakeAgent.baseUrl });
  });

  afterAll(async () => {
    if (backend) {
      await backend.stop();
    }
    if (fakeAgent) {
      await fakeAgent.stop();
    }
  });

  it("POST /api/ingest with an empty body returns the agent's ingest summary", async () => {
    const response = await fetch(`${backend.baseUrl}/api/ingest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(200);
    const data = await response.json();
    // The proxy echoes the agent's result verbatim.
    expect(data).toEqual(FAKE_INGEST_RESULT);
  });

  it("POST /api/ingest rejects a malformed arxiv_ids with 400", async () => {
    const response = await fetch(`${backend.baseUrl}/api/ingest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ arxiv_ids: "not-an-array" }),
    });

    expect(response.status).toBe(400);
    const data = await response.json();
    expect(typeof data.error).toBe("string");
  });
});
