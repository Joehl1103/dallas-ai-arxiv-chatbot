// backend/src/server.ts
import express, { type Express } from "express"
import cors from "cors"
import { MOCK_RESPONSE } from "./mock"

// Builds the Express app without starting a listener, so tests can drive it
// directly via supertest and index.ts can own the actual listen() call.
export function createApp(): Express {
  const app = express()

  // Enable CORS for all origins. The future Vite dev server runs on a different
  // origin/port, so without this the browser blocks the response. Dev-only —
  // tighten to a specific origin before production.
  app.use(cors())

  // Parse JSON request bodies. The body is ignored this iteration, but parsing
  // it keeps the route shaped like the real one.
  app.use(express.json())

  // Health check — proves the server is up.
  app.get("/health", function handleHealth(_request, response) {
    response.json({ status: "ok" })
  })

  // Chat endpoint — ignores the request body and returns the hardcoded mock.
  // The real partner /ask call replaces the mock in iteration 2.
  app.post("/api/chat", function handleChat(_request, response) {
    response.json(MOCK_RESPONSE)
  })

  return app
}
