// backend/src/server.test.ts
import { describe, test, expect } from "vitest"
import request from "supertest"
import { createApp } from "./server"
import { MOCK_RESPONSE } from "./mock"

// Integration tests: drive the real Express app via supertest. No live socket —
// supertest binds an ephemeral port around the app for each request.
describe("backend vertical slice", () => {
  describe("GET /health", () => {
    test("returns 200 and { status: 'ok' } — proves the server boots", async () => {
      const app = createApp()
      const response = await request(app).get("/health")

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ status: "ok" })
    })
  })

  describe("POST /api/chat", () => {
    test("returns 200 and the exact mock response, ignoring the body", async () => {
      const app = createApp()
      const response = await request(app)
        .post("/api/chat")
        .send({ anything: "is ignored this iteration" })

      expect(response.status).toBe(200)
      expect(response.body).toEqual(MOCK_RESPONSE)
    })

    test("sends a CORS header so a cross-origin browser can read it", async () => {
      const app = createApp()
      const response = await request(app)
        .post("/api/chat")
        .set("Origin", "http://localhost:5173")
        .send({})

      expect(response.headers["access-control-allow-origin"]).toBe("*")
    })
  })
})
