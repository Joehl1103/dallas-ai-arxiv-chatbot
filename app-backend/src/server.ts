// backend/src/server.ts
import express, { type Express, type Response } from "express"
import cors from "cors"
import { AgentServiceError, type AgentClient } from "./agent-client"
import type { ExchangeStore } from "./exchange-store"
import type { AskResponse, ErrorResponse } from "./types"

// Everything the routes need from the outside world. index.ts composes the
// real agent client + store; tests inject fakes — no mocking library needed.
export interface AppDeps {
  agentClient: AgentClient
  exchangeStore: ExchangeStore
}

// Translate a failed agent call into the HTTP error the client sees. A 502
// says "the upstream agent failed, not this server". Agent 5xx and network
// errors get the ingest hint because the most common cause during development
// is asking before any papers are in the vector database.
function sendAgentError(response: Response, error: AgentServiceError, withIngestHint: boolean) {
  const body: ErrorResponse = { error: error.message }
  if (withIngestHint && (error.status === undefined || error.status >= 500)) {
    body.hint = "If no papers have been ingested yet, call POST /api/ingest first."
  }
  response.status(502).json(body)
}

// Builds the Express app without starting a listener, so tests can drive it
// directly via supertest and index.ts can own the actual listen() call.
export function createApp(deps: AppDeps): Express {
  const { agentClient, exchangeStore } = deps
  const app = express()

  // Enable CORS for all origins. The Vite dev server runs on a different
  // origin/port, so without this the browser blocks the response. Dev-only —
  // tighten to a specific origin before production.
  app.use(cors())

  // Parse JSON request bodies.
  app.use(express.json())

  // Health check — proves the server is up.
  app.get("/health", function handleHealth(_request, response) {
    response.json({ status: "ok" })
  })

  // Chat endpoint: forward the query to the agent service, record the
  // exchange, and return the contract shape the frontend expects.
  app.post("/api/chat", async function handleChat(request, response) {
    const { query, user_id } = request.body ?? {}
    // `history` is accepted in the body but not forwarded — carrying
    // conversational context is an agent-side feature for a later iteration.

    if (typeof query !== "string" || query.trim() === "") {
      const body: ErrorResponse = { error: "query must be a non-empty string" }
      response.status(400).json(body)
      return
    }

    // #50 (stop button): if the client disconnects (the frontend aborted its
    // fetch), abort our own call to the agent instead of letting it run to
    // completion with no one listening.
    //
    // We listen on `response.on('close')`, not `request.on('close')` — in
    // Node's http module the *request* stream's 'close' event fires as soon
    // as the client finishes sending the request body, which happens right
    // after the request arrives and long before we've responded. The
    // *response* stream's 'close' event, by contrast, only fires once
    // either (a) we've finished sending our response, or (b) the underlying
    // connection was torn down early — exactly the client-disconnect case
    // we care about. `response.writableEnded` tells those two apart: it's
    // true for (a) and still false for (b).
    const abortController = new AbortController()
    response.on("close", function onResponseClose() {
      if (!response.writableEnded) {
        abortController.abort()
      }
    })

    let result
    try {
      result = await agentClient.ask({ query }, abortController.signal)
    } catch (error) {
      // The client is already gone — there is no one to send a response to,
      // and calling response.status(...).json(...) on a closed connection
      // would just throw. Silently stop instead of treating this as a
      // server error.
      if (abortController.signal.aborted) {
        return
      }
      if (error instanceof AgentServiceError) {
        sendAgentError(response, error, true)
        return
      }
      throw error
    }

    const exchange = await exchangeStore.create({
      query,
      answer: result.answer,
      sources: result.sources,
      user_id: typeof user_id === "string" && user_id !== "" ? user_id : "anon",
    })

    const body: AskResponse = {
      answer: result.answer,
      // Narrow the agent's citations to the contract shape; the full
      // citations live on the stored exchange.
      sources: result.sources.map(function narrowSource(source) {
        return { n: source.n, title: source.title, section: source.section, text: source.text }
      }),
      // The agent service does not report token usage yet — zeroed to keep
      // the frontend contract stable.
      usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
      trace_id: exchange.id,
    }
    response.json(body)
  })

  // Ingest endpoint: thin proxy to the agent's POST /ingest. An empty body
  // lets the agent fall back to its default paper set. This route survives
  // when manual PDF/HTML ingestion later replaces the arxiv_ids payload.
  app.post("/api/ingest", async function handleIngest(request, response) {
    const { arxiv_ids, force } = request.body ?? {}

    const validIds =
      arxiv_ids === undefined ||
      (Array.isArray(arxiv_ids) &&
        arxiv_ids.every((id) => typeof id === "string" && id.trim() !== ""))
    if (!validIds) {
      const body: ErrorResponse = { error: "arxiv_ids must be an array of non-empty strings" }
      response.status(400).json(body)
      return
    }
    if (force !== undefined && typeof force !== "boolean") {
      const body: ErrorResponse = { error: "force must be a boolean" }
      response.status(400).json(body)
      return
    }

    try {
      const result = await agentClient.ingest({ arxiv_ids, force })
      response.json(result)
    } catch (error) {
      if (error instanceof AgentServiceError) {
        sendAgentError(response, error, false)
        return
      }
      throw error
    }
  })

  return app
}
