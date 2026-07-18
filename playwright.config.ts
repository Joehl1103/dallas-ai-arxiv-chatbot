// Root Playwright config for the E2E layer (issue #88 / #98).
//
// This is the fourth test layer, sitting above unit (Vitest + Testing
// Library), backend (Vitest + supertest), and cross-service integration
// (test/integration/, real backend + fake agent over HTTP). E2E drives a
// real Chromium browser against the REAL frontend and REAL backend, with
// only the agent service faked — see docs/superpowers/specs/
// 2026-07-17-e2e-test-layer-design.md for the full design.
//
// Three fixed ports, chosen to avoid clashing with any dev server a
// developer might already have running locally (frontend dev is 5173,
// backend dev is 3001, agent dev is 8000):
//   - fake agent:  8100
//   - backend:     3101
//   - frontend:    4173 (vite preview's own default)
//
// Boot order matters: the fake agent must be listening before the backend
// starts (AGENT_SERVICE_URL points at it), and the frontend's build must
// happen with VITE_API_URL baked in — import.meta.env.VITE_API_URL is
// resolved at BUILD time, not at runtime, so the "build" step below sets it
// before `vite build` ever runs. Playwright's `webServer` array starts
// entries in order and can run a one-shot "build" command inline.
import { defineConfig } from "@playwright/test";

const FAKE_AGENT_PORT = 8100;
const BACKEND_PORT = 3101;
const FRONTEND_PORT = 4173;

const FAKE_AGENT_URL = `http://localhost:${FAKE_AGENT_PORT}`;
const BACKEND_URL = `http://localhost:${BACKEND_PORT}`;
const FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;

export default defineConfig({
  testDir: "test/e2e",
  // Chromium only for now (see design spec's Scope: "Out — cross-browser
  // matrix"). Add more projects later if a real cross-browser bug shows up.
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],

  // Single worker, no parallelism. All specs share ONE stateful fake-agent
  // process (a single fixed-port webServer, below), whose in-memory corpus
  // POST /ingest mutates and POST /reset clears. Parallel workers would race
  // one spec's reset against another's ingest against the SAME shared state,
  // which flaked the suite order-dependently. Running serially — reset,
  // then drive, one spec at a time — makes each spec's corpus state its own.
  // The suite is tiny (4 specs, a few seconds), so serialization is cheap.
  workers: 1,
  fullyParallel: false,

  use: {
    // Every spec navigates with relative paths (e.g. page.goto("/")) against
    // the frontend's vite-preview server.
    baseURL: FRONTEND_URL,
  },

  // Per-test timeout: E2e tests drive a real browser (navigation, API
  // round-trips, DOM interactions) and need more headroom than the
  // integration suite's HTTP-only 20s. 30s is a reasonable default; bump
  // if individual specs prove slower. Server startup timeouts are set
  // separately on each webServer entry below.
  timeout: 30_000,

  // Retry twice on CI, never locally. These specs drive a real browser
  // against a freshly-built `vite preview` on a shared GitHub runner, so an
  // occasional cold first paint can push the composer's first render past
  // the per-test timeout even though the assertion is sound. A spec that
  // fails then passes on retry is reported as "flaky" (visible in the run
  // summary) but keeps the job green, without weakening what any test
  // checks. Locally the environment is fast and deterministic, so retries
  // stay off to surface real failures immediately.
  retries: process.env.CI ? 2 : 0,

  webServer: [
    {
      // 1. Fake agent first — the backend's AGENT_SERVICE_URL points here,
      // so it must already be listening before the backend boots. The fake
      // agent has no "/" route (only /ask, /ingest, /corpus), so Playwright's
      // readiness probe must target a real route — GET /corpus is a safe,
      // side-effect-free choice.
      command: "npx tsx test/e2e/helpers/serve-fake-agent.ts",
      url: `${FAKE_AGENT_URL}/corpus`,
      reuseExistingServer: !process.env.CI,
      timeout: 20_000,
    },
    {
      // 2. Real backend subprocess, pointed at the fake agent. `npm start`
      // maps to `tsx src/index.ts` (see test/integration/helpers/backend.ts
      // for the same pattern used by the integration suite).
      command: "npm start",
      cwd: "app-backend",
      env: {
        PORT: String(BACKEND_PORT),
        AGENT_SERVICE_URL: FAKE_AGENT_URL,
      },
      url: `${BACKEND_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 20_000,
    },
    {
      // 3. Real frontend, built against the real backend's URL, then served
      // via `vite preview` — the real production build, not the dev server
      // (closest to what actually ships). VITE_API_URL is read at BUILD
      // time (app-frontend/src/lib/api.ts), so it must be set before
      // `vite build` runs, not just before `vite preview`.
      command: `npm run build && npx vite preview --port ${FRONTEND_PORT} --strictPort`,
      cwd: "app-frontend",
      env: {
        VITE_API_URL: BACKEND_URL,
      },
      url: FRONTEND_URL,
      reuseExistingServer: !process.env.CI,
      // The build itself (tsc -b && vite build) plus preview startup is the
      // slowest step in the whole stack, so it gets the most headroom.
      timeout: 120_000,
    },
  ],
});
