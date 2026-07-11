// Repo-level integration test for the chat *error* contract.
//
// Proves that when the agent service fails because its LLM/embedding provider
// (Ollama) is unreachable, the real backend surfaces a clean, actionable
// message to the browser — a 503 with the "start Ollama" text — rather than an
// opaque 502 "something went wrong". This is the exact path a user hits when
// Ollama is not running locally.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startBackend, type RunningBackend } from "./helpers/backend";
import { startFakeAgent, type RunningFakeAgent } from "./helpers/fake-agent";

const TEST_PORT = 4125;

const OLLAMA_DOWN_DETAIL =
  "Cannot reach the Ollama service. Make sure Ollama is running " +
  "(`ollama serve`) with the required models pulled, and that " +
  "OLLAMA_BASE_URL points at it, then try again.";

describe("chat error contract (repo integration)", () => {
  let fakeAgent: RunningFakeAgent;
  let backend: RunningBackend;

  // The fake agent responds to /ask with a 503 + FastAPI-shaped { detail },
  // mirroring the agent's ProviderUnavailableError handler when Ollama is down.
  beforeAll(async () => {
    fakeAgent = await startFakeAgent({
      askStatus: 503,
      askDetail: OLLAMA_DOWN_DETAIL,
    });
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

  it("surfaces an Ollama-down agent 503 as a 503 with the actionable message", async () => {
    const response = await fetch(`${backend.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "What is DPR?", history: [], user_id: "anon" }),
    });

    // A downstream-dependency outage is a 503, not a generic 502.
    expect(response.status).toBe(503);

    const data = await response.json();
    // The browser receives the clean, actionable provider message...
    expect(data.error).toBe(OLLAMA_DOWN_DETAIL);
    expect(data.error).toMatch(/Ollama/);
    // ...and NOT the misleading "ingest papers first" hint.
    expect(data.hint).toBeUndefined();
  });
});
