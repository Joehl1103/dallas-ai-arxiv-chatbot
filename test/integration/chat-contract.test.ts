// Repo-level integration test for the frontend<->backend chat contract.
//
// This runs the REAL backend as a subprocess and talks to it over HTTP,
// asserting the response shape both sides agreed on in issue #4. Unlike the
// frontend-level integration test (which stubs fetch), this proves the two
// services actually talk over a real socket, catching port / CORS / route /
// boot drift.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startBackend, type RunningBackend } from "./helpers/backend";

// A non-default port, so this test proves PORT config works and never clashes
// with a dev server on the default 3001.
const TEST_PORT = 4123;

// The origin a browser dev server would send; used to exercise CORS preflight.
const BROWSER_ORIGIN = "http://localhost:5173";

describe("chat contract (repo integration)", () => {
  let backend: RunningBackend;

  // Start the real backend once for the whole suite.
  beforeAll(async () => {
    backend = await startBackend(TEST_PORT);
  });

  // Always tear the subprocess down, even if a test failed.
  afterAll(async () => {
    if (backend) {
      await backend.stop();
    }
  });

  it("POST /api/chat returns 200 with the agreed response shape", async () => {
    const requestBody = {
      query: "What is dense passage retrieval?",
      history: [],
      user_id: "anon",
    };

    const response = await fetch(`${backend.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    });

    expect(response.status).toBe(200);

    const data = await response.json();

    // Top-level contract fields.
    expect(typeof data.answer).toBe("string");
    expect(Array.isArray(data.sources)).toBe(true);
    expect(typeof data.trace_id).toBe("string");

    // Usage accounting block.
    expect(data.usage).toMatchObject({
      input_tokens: expect.any(Number),
      output_tokens: expect.any(Number),
      cost_usd: expect.any(Number),
    });

    // Each source item is shaped { n, title, section, text }.
    const firstSource = data.sources[0];
    expect(firstSource).toMatchObject({
      n: expect.any(Number),
      title: expect.any(String),
      section: expect.any(String),
      text: expect.any(String),
    });
  });

  it("OPTIONS /api/chat preflight succeeds so a browser origin is not blocked", async () => {
    const response = await fetch(`${backend.baseUrl}/api/chat`, {
      method: "OPTIONS",
      headers: {
        Origin: BROWSER_ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });

    // cors() answers a preflight with a 2xx (Express commonly uses 204).
    expect(response.status).toBeGreaterThanOrEqual(200);
    expect(response.status).toBeLessThan(300);

    // The browser needs an allow-origin header back or it blocks the response.
    const allowOrigin = response.headers.get("access-control-allow-origin");
    expect(allowOrigin).toBeTruthy();
  });
});
