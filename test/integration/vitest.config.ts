import { defineConfig } from "vitest/config";

// Vitest config for the repo-level integration suite. These tests spawn the
// real backend as a subprocess and talk to it over HTTP, so they run in a node
// environment and get a generous timeout to cover process startup.
export default defineConfig({
  test: {
    include: ["test/integration/**/*.test.ts"],
    environment: "node",
    // Server startup + HTTP round-trips need more headroom than a unit test.
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
