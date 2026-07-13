// backend/src/server.test.ts
import { describe, test, expect } from "vitest"
import request from "supertest"
import { createApp } from "./server"
import {
  AgentServiceError,
  type AgentAskResult,
  type AgentClient,
  type AgentIngestResult,
  type AgentSourceCitation,
} from "./agent-client"
import { createInMemoryExchangeStore } from "./exchange-store"

// A citation as the agent service would return it — richer than the narrowed
// Source shape the chat endpoint responds with.
const AGENT_CITATION: AgentSourceCitation = {
  n: 1,
  chunk_id: "chunk-abc",
  score: 0.87,
  title: "DPR",
  arxiv_id: "2004.04906",
  section: "Method",
  text: "Dense passage retrieval uses dense embeddings...",
  chunk_index: 3,
}

const AGENT_ASK_RESULT: AgentAskResult = {
  answer: "DPR replaces sparse retrieval with dense embeddings [1]",
  sources: [AGENT_CITATION],
}

const AGENT_INGEST_RESULT: AgentIngestResult = {
  requested: ["2004.04906"],
  indexed: ["2004.04906"],
  skipped_already_indexed: [],
  papers_loaded: 1,
  total_sections: 8,
  total_chunks: 42,
  vector_size: 768,
}

// Hand-rolled fake agent client: records calls, returns canned results, and
// can be flipped to throw — no mocking library needed.
function createFakeAgentClient(overrides?: Partial<AgentClient>) {
  const calls: { ask: unknown[]; ingest: unknown[] } = { ask: [], ingest: [] }
  const client: AgentClient = {
    async ask(req) {
      calls.ask.push(req)
      return AGENT_ASK_RESULT
    },
    async ingest(req) {
      calls.ingest.push(req)
      return AGENT_INGEST_RESULT
    },
    ...overrides,
  }
  return { client, calls }
}

function buildApp(overrides?: Partial<AgentClient>) {
  const { client, calls } = createFakeAgentClient(overrides)
  const exchangeStore = createInMemoryExchangeStore()
  const app = createApp({ agentClient: client, exchangeStore })
  return { app, calls, exchangeStore }
}

describe("backend routes", () => {
  describe("GET /health", () => {
    test("returns 200 and { status: 'ok' } — proves the server boots", async () => {
      const { app } = buildApp()
      const response = await request(app).get("/health")

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ status: "ok" })
    })
  })

  describe("POST /api/chat", () => {
    test("forwards the query to the agent and returns the contract shape", async () => {
      const { app, calls } = buildApp()
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "What is DPR?", history: [], user_id: "anon" })

      expect(response.status).toBe(200)
      // Only the query is forwarded; history is agent-side future work.
      expect(calls.ask).toEqual([{ query: "What is DPR?" }])
      expect(response.body.answer).toBe(AGENT_ASK_RESULT.answer)
      // Sources are narrowed to the contract's four fields.
      expect(response.body.sources).toEqual([
        { n: 1, title: "DPR", section: "Method", text: AGENT_CITATION.text },
      ])
      // Usage is zeroed until the agent reports real token accounting.
      expect(response.body.usage).toEqual({ input_tokens: 0, output_tokens: 0, cost_usd: 0 })
      expect(response.body.trace_id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      )
    })

    test("creates an exchange retrievable by trace_id, keeping full citations", async () => {
      const { app, exchangeStore } = buildApp()
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "What is DPR?", user_id: "user-7" })

      const exchange = await exchangeStore.get(response.body.trace_id)
      expect(exchange).toBeDefined()
      expect(exchange?.query).toBe("What is DPR?")
      expect(exchange?.answer).toBe(AGENT_ASK_RESULT.answer)
      expect(exchange?.user_id).toBe("user-7")
      // The stored exchange keeps the agent's full citation, not the
      // narrowed HTTP shape.
      expect(exchange?.sources).toEqual([AGENT_CITATION])
    })

    test("defaults user_id to 'anon' when absent", async () => {
      const { app, exchangeStore } = buildApp()
      const response = await request(app).post("/api/chat").send({ query: "hi" })

      const exchange = await exchangeStore.get(response.body.trace_id)
      expect(exchange?.user_id).toBe("anon")
    })

    test("returns 400 when query is missing or empty", async () => {
      const { app, calls } = buildApp()

      const missing = await request(app).post("/api/chat").send({})
      expect(missing.status).toBe(400)
      expect(missing.body.error).toMatch(/query/)

      const empty = await request(app).post("/api/chat").send({ query: "   " })
      expect(empty.status).toBe(400)

      expect(calls.ask).toEqual([])
    })

    test("maps an agent 5xx to 502 with the ingest hint", async () => {
      const { app } = buildApp({
        async ask() {
          throw new AgentServiceError("agent service responded 500 on /ask: boom", 500)
        },
      })
      const response = await request(app).post("/api/chat").send({ query: "hi" })

      expect(response.status).toBe(502)
      expect(response.body.error).toMatch(/500/)
      expect(response.body.hint).toMatch(/POST \/api\/ingest/)
    })

    test("maps a network failure to 502 with the ingest hint", async () => {
      const { app } = buildApp({
        async ask() {
          throw new AgentServiceError("agent service unreachable at http://x/ask: refused")
        },
      })
      const response = await request(app).post("/api/chat").send({ query: "hi" })

      expect(response.status).toBe(502)
      expect(response.body.hint).toMatch(/ingest/)
    })

    test("omits the hint on an agent 4xx — not an ingestion problem", async () => {
      const { app } = buildApp({
        async ask() {
          throw new AgentServiceError("agent service responded 422 on /ask: bad", 422)
        },
      })
      const response = await request(app).post("/api/chat").send({ query: "hi" })

      expect(response.status).toBe(502)
      expect(response.body.hint).toBeUndefined()
    })

    test("sends a CORS header so a cross-origin browser can read it", async () => {
      const { app } = buildApp()
      const response = await request(app)
        .post("/api/chat")
        .set("Origin", "http://localhost:5173")
        .send({ query: "hi" })

      expect(response.headers["access-control-allow-origin"]).toBe("*")
    })

    // #50: a client disconnect (the frontend's stop button aborting its
    // fetch) must propagate to the agent call, not just be ignored while the
    // agent keeps running to completion unattended.
    describe("client disconnect (#50 stop button)", () => {
      test("closing the request aborts the signal passed to agentClient.ask", async () => {
        // A fake ask() that never resolves on its own — the only way this
        // promise settles is if the signal it was given aborts. Recording
        // the signal lets the test assert it was actually aborted, not just
        // that the request handler returned.
        let capturedSignal: AbortSignal | undefined
        const neverResolves = new Promise<AgentAskResult>(() => {
          // intentionally never settles
        })
        const { client, calls } = createFakeAgentClient({
          async ask(req, signal) {
            calls.ask.push(req)
            capturedSignal = signal
            return neverResolves
          },
        })
        const exchangeStore = createInMemoryExchangeStore()
        const app = createApp({ agentClient: client, exchangeStore })

        const pendingRequest = request(app).post("/api/chat").send({ query: "hi" })
        // supertest's Test object is lazy — it only actually dispatches the
        // request once awaited/`.end()`ed. Attach a no-op callback so the
        // request is sent immediately instead of waiting for this test to
        // await the promise (which we deliberately never do, since we abort
        // before a response would ever arrive).
        pendingRequest.end(() => {
          // Expected: aborting the client request surfaces here as an
          // error callback (e.g. ECONNRESET), not a normal response.
        })

        // Give Express a tick to invoke the route handler and call ask(),
        // then simulate the client hanging up before a response arrives.
        await new Promise((resolve) => setTimeout(resolve, 50))
        pendingRequest.abort()

        // Poll for the signal to appear aborted — supertest's abort() closes
        // the underlying socket asynchronously, so 'close' may fire a tick
        // or two after abort() returns.
        await new Promise<void>((resolve, reject) => {
          const start = Date.now()
          const check = () => {
            if (capturedSignal?.aborted) {
              resolve()
              return
            }
            if (Date.now() - start > 1000) {
              reject(new Error("signal never aborted within 1000ms"))
              return
            }
            setTimeout(check, 10)
          }
          check()
        })

        expect(capturedSignal?.aborted).toBe(true)
      })

      test("an aborted agent call does not become a 5xx the client would see", async () => {
        // Mirrors the design's "the client is already gone" note: once the
        // response has closed early (client disconnected), the handler must
        // not attempt response.status(...).json(...) on the closed
        // connection. The fake ask() rejects with the same AgentServiceError
        // an aborted fetch would produce, *after* the disconnect has been
        // observed — proving the handler checks `abortController.signal`
        // rather than blindly mapping every AgentServiceError to a 502.
        let sawAbortBeforeReject = false
        const { client } = createFakeAgentClient({
          async ask(_req, signal) {
            await new Promise<void>((resolve) => {
              signal?.addEventListener("abort", () => {
                sawAbortBeforeReject = true
                resolve()
              })
            })
            throw new AgentServiceError("agent service unreachable: aborted")
          },
        })
        const exchangeStore = createInMemoryExchangeStore()
        const app = createApp({ agentClient: client, exchangeStore })

        const pendingRequest = request(app).post("/api/chat").send({ query: "hi" })
        pendingRequest.end(() => {
          // Expected: the client's own abort surfaces here, not a response.
        })

        await new Promise((resolve) => setTimeout(resolve, 50))
        pendingRequest.abort()

        // Wait for the fake ask() to observe the abort and reject — this is
        // the moment the (now-unreachable) sendAgentError branch would have
        // fired had the handler not guarded on abortController.signal.aborted.
        await new Promise((resolve) => setTimeout(resolve, 100))

        expect(sawAbortBeforeReject).toBe(true)
      })

      test("does not persist an exchange when the client disconnects before the agent responds", async () => {
        // exchangeStore.create() only runs after `await agentClient.ask(...)`
        // resolves (server.ts) — if the request handler returns early on an
        // aborted signal, that line is never reached. This test proves it
        // rather than inferring it from reading the code: the fake ask()
        // rejects once it observes the abort, exactly like a real aborted
        // fetch would, and we then check the store directly.
        const { client } = createFakeAgentClient({
          async ask(_req, signal) {
            await new Promise<void>((resolve) => {
              signal?.addEventListener("abort", () => resolve())
            })
            throw new AgentServiceError("agent service unreachable: aborted")
          },
        })
        const exchangeStore = createInMemoryExchangeStore()
        const app = createApp({ agentClient: client, exchangeStore })

        const pendingRequest = request(app).post("/api/chat").send({ query: "hi" })
        pendingRequest.end(() => {
          // Expected: the client's own abort surfaces here, not a response.
        })

        await new Promise((resolve) => setTimeout(resolve, 50))
        pendingRequest.abort()

        // Give the fake ask() time to observe the abort, reject, and let the
        // handler's catch block run (and, if this test is meant to fail,
        // time for a wrongly-placed exchangeStore.create() to run too).
        await new Promise((resolve) => setTimeout(resolve, 100))

        expect(await exchangeStore.list()).toEqual([])
      })
    })
  })

  describe("POST /api/ingest", () => {
    test("forwards arxiv_ids and force, echoing the agent result", async () => {
      const { app, calls } = buildApp()
      const response = await request(app)
        .post("/api/ingest")
        .send({ arxiv_ids: ["2004.04906"], force: true })

      expect(response.status).toBe(200)
      expect(calls.ingest).toEqual([{ arxiv_ids: ["2004.04906"], force: true }])
      expect(response.body).toEqual(AGENT_INGEST_RESULT)
    })

    test("empty body forwards no ids so the agent's defaults apply", async () => {
      const { app, calls } = buildApp()
      const response = await request(app).post("/api/ingest").send({})

      expect(response.status).toBe(200)
      expect(calls.ingest).toEqual([{ arxiv_ids: undefined, force: undefined }])
    })

    test("returns 400 when arxiv_ids is not an array of non-empty strings", async () => {
      const { app, calls } = buildApp()

      const notArray = await request(app).post("/api/ingest").send({ arxiv_ids: "2004.04906" })
      expect(notArray.status).toBe(400)
      expect(notArray.body.error).toMatch(/arxiv_ids/)

      const emptyString = await request(app).post("/api/ingest").send({ arxiv_ids: [""] })
      expect(emptyString.status).toBe(400)

      expect(calls.ingest).toEqual([])
    })

    test("returns 400 when force is not a boolean", async () => {
      const { app } = buildApp()
      const response = await request(app).post("/api/ingest").send({ force: "yes" })

      expect(response.status).toBe(400)
      expect(response.body.error).toMatch(/force/)
    })

    test("maps an agent failure to 502 without the ingest hint", async () => {
      const { app } = buildApp({
        async ingest() {
          throw new AgentServiceError("agent service unreachable at http://x/ingest: refused")
        },
      })
      const response = await request(app).post("/api/ingest").send({})

      expect(response.status).toBe(502)
      expect(response.body.hint).toBeUndefined()
    })
  })
})
