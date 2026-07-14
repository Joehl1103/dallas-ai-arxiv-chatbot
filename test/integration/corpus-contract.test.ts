// Repo-level integration test for the corpus proxy contract (issue #65).
//
// Runs the REAL backend as a subprocess pointed at a fake agent service, and
// asserts GET /api/corpus forwards to the agent's GET /corpus and returns
// its rows verbatim, over a real HTTP socket (not an in-process createApp
// call) — the same style as chat-contract.test.ts and ingest-contract.test.ts.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startBackend, type RunningBackend } from "./helpers/backend";
import {
  startFakeAgent,
  FAKE_CORPUS_RESULT,
  type RunningFakeAgent,
} from "./helpers/fake-agent";

// A different non-default port from the other contract suites, so they
// never clash even if vitest runs files in parallel.
const TEST_PORT = 4125;

describe("corpus contract (repo integration)", () => {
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

  it("GET /api/corpus returns the agent's corpus rows verbatim", async () => {
    const response = await fetch(`${backend.baseUrl}/api/corpus`);

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toEqual(FAKE_CORPUS_RESULT);
  });

  it("each row is shaped {arxiv_id, title, abstract, authors, published, indexed}", async () => {
    const response = await fetch(`${backend.baseUrl}/api/corpus`);
    const data = await response.json();

    expect(Array.isArray(data.papers)).toBe(true);
    expect(data.papers.length).toBeGreaterThan(0);

    for (const paper of data.papers) {
      expect(paper).toMatchObject({
        arxiv_id: expect.any(String),
        title: expect.any(String),
        abstract: expect.any(String),
        published: expect.any(String),
        indexed: expect.any(Boolean),
      });
      expect(Array.isArray(paper.authors)).toBe(true);
    }
  });

  it("mixes indexed and not-indexed rows, matching the union-of-seed-and-Qdrant contract", async () => {
    const response = await fetch(`${backend.baseUrl}/api/corpus`);
    const data = await response.json();

    const indexedFlags = data.papers.map((paper: { indexed: boolean }) => paper.indexed);
    expect(indexedFlags).toContain(true);
    expect(indexedFlags).toContain(false);
  });
});
