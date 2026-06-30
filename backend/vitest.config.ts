import { defineConfig } from "vitest/config"

// Vitest runs the integration tests in a Node environment (no DOM needed —
// we drive the Express app directly via supertest).
export default defineConfig({
  test: {
    environment: "node",
  },
})
