// backend/src/server.ts
import express, { type Express, type Response } from "express";
import cors from "cors";
import { AgentServiceError, type AgentClient, type AgentSourceCitation } from "./agent-client";
import type { ExchangeStore } from "./exchange-store";
import type { AskResponse, ErrorResponse, Source } from "./types";
import { findLastDoneEvent, formatSse } from "./sse";

// Everything the routes need from the outside world. index.ts composes the
// real agent client + store; tests inject fakes — no mocking library needed.
export interface AppDeps {
  agentClient: AgentClient;
  exchangeStore: ExchangeStore;
}

// Translate a failed agent call into the HTTP error the client sees. A 502
// says "the upstream agent failed, not this server". Agent 5xx and network
// errors get the ingest hint because the most common cause during development
// is asking before any papers are in the vector database.
function sendAgentError(
  response: Response,
  error: AgentServiceError,
  withIngestHint: boolean,
) {
  const body: ErrorResponse = { error: error.message };
  if (withIngestHint && (error.status === undefined || error.status >= 500)) {
    body.hint =
      "If no papers have been ingested yet, call POST /api/ingest first.";
  }
  response.status(502).json(body);
}

// Handle an error that isn't an AgentServiceError — a bug or an unexpected
// runtime failure. Log it server-side and return a generic JSON 500, so API
// clients still get the JSON ErrorResponse shape rather than the HTML page
// Express's default error handler would produce.
function sendUnexpectedError(
  response: Response,
  context: string,
  error: unknown,
) {
  console.error(`Unexpected error in ${context}:`, error);
  const body: ErrorResponse = { error: "Internal server error" };
  response.status(500).json(body);
}

// Builds the Express app without starting a listener, so tests can drive it
// directly via supertest and index.ts can own the actual listen() call.
export function createApp(deps: AppDeps): Express {
  const { agentClient, exchangeStore } = deps;
  const app = express();

  // Enable CORS for all origins. The Vite dev server runs on a different
  // origin/port, so without this the browser blocks the response. Dev-only —
  // tighten to a specific origin before production.
  app.use(cors());

  // Parse JSON request bodies.
  app.use(express.json());

  // Health check — proves the server is up.
  app.get("/health", function handleHealth(_request, response) {
    response.json({ status: "ok" });
  });
  // Chat endpoint: forward the query to the agent service, record the
  // exchange, and return the contract shape the frontend expects.
  app.post("/api/chat", async function handleChat(request, response) {
    const { query, user_id } = request.body ?? {};
    // `history` is accepted in the body but not forwarded — carrying
    // conversational context is an agent-side feature for a later iteration.

    if (typeof query !== "string" || query.trim() === "") {
      const body: ErrorResponse = { error: "query must be a non-empty string" };
      response.status(400).json(body);
      return;
    }

    let result;
    try {
      result = await agentClient.ask({ query });
    } catch (error) {
      if (error instanceof AgentServiceError) {
        sendAgentError(response, error, true);
        return;
      }
      sendUnexpectedError(response, "chat handler", error);
      return;
    }

    let exchange;
    try {
      exchange = await exchangeStore.create({
        query,
        answer: result.answer,
        sources: result.sources,
        user_id:
          typeof user_id === "string" && user_id !== "" ? user_id : "anon",
      });
    } catch (error) {
      // A store failure (e.g. Postgres unreachable) shouldn't leak a stack
      // trace to the client — log it server-side and return a generic 500.
      console.error("Failed to persist exchange:", error);
      const body: ErrorResponse = { error: "Failed to save chat exchange" };
      response.status(500).json(body);
      return;
    }

    const body: AskResponse = {
      answer: result.answer,
      // Narrow the agent's citations to the contract shape; the full
      // citations live on the stored exchange.
      sources: result.sources.map(function narrowSource(source) {
        return {
          n: source.n,
          title: source.title,
          section: source.section,
          text: source.text,
        };
      }),
      // The agent service does not report token usage yet — zeroed to keep
      // the frontend contract stable.
      usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
      trace_id: exchange.id,
    };
    response.json(body);
  });

  // Streaming chat: proxy agent POST /ask (SSE) to the browser.
  // Issue #22 Slice 4 — frontend still uses unary /api/chat until Slice 5.
  app.post("/api/chat/stream", async function handleChatStream(request, response) {
    const { query, user_id } = request.body ?? {};

    if (typeof query !== "string" || query.trim() === "") {
      const body: ErrorResponse = { error: "query must be a non-empty string" };
      response.status(400).json(body);
      return;
    }

    let upstream: ReadableStream<Uint8Array>;
    try {
      upstream = await agentClient.askStream({ query });
    } catch (error) {
      if (error instanceof AgentServiceError) {
        sendAgentError(response, error, true);
        return;
      }
      sendUnexpectedError(response, "chat stream handler", error);
      return;
    }

    response.status(200);
    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("Connection", "keep-alive");
    // Disable proxy buffering when present (nginx).
    response.setHeader("X-Accel-Buffering", "no");
    if (typeof response.flushHeaders === "function") {
      response.flushHeaders();
    }

    const reader = upstream.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = "";

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        sseBuffer += chunk;
        response.write(chunk);
      }
    } catch (error) {
      console.error("Error while proxying chat stream:", error);
      response.write(
        formatSse({
          type: "error",
          message: "Stream interrupted while reading from the agent service",
        }),
      );
      response.end();
      return;
    }

    const doneEvent = findLastDoneEvent(sseBuffer);
    if (doneEvent) {
      const agentSources = Array.isArray(doneEvent.sources)
        ? (doneEvent.sources as AgentSourceCitation[])
        : [];
      try {
        const exchange = await exchangeStore.create({
          query,
          answer: doneEvent.answer,
          sources: agentSources,
          user_id:
            typeof user_id === "string" && user_id !== "" ? user_id : "anon",
        });
        const narrowed: Source[] = agentSources.map(function narrowSource(source) {
          return {
            n: source.n,
            title: source.title,
            section: source.section,
            text: source.text,
          };
        });
        // Extra event so the UI can attach trace_id after tokens finish.
        response.write(
          formatSse({
            type: "meta",
            trace_id: exchange.id,
            sources: narrowed,
            usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
          }),
        );
      } catch (error) {
        console.error("Failed to persist streamed exchange:", error);
        response.write(
          formatSse({
            type: "error",
            message: "Failed to save chat exchange",
          }),
        );
      }
    }

    response.end();
  });

  // Ingest endpoint: thin proxy to the agent's POST /ingest. An empty body
  // lets the agent fall back to its default paper set. This route survives
  // when manual PDF/HTML ingestion later replaces the arxiv_ids payload.
  app.post("/api/ingest", async function handleIngest(request, response) {
    const { arxiv_ids, force } = request.body ?? {};

    const validIds =
      arxiv_ids === undefined ||
      (Array.isArray(arxiv_ids) &&
        arxiv_ids.every((id) => typeof id === "string" && id.trim() !== ""));
    if (!validIds) {
      const body: ErrorResponse = {
        error: "arxiv_ids must be an array of non-empty strings",
      };
      response.status(400).json(body);
      return;
    }
    if (force !== undefined && typeof force !== "boolean") {
      const body: ErrorResponse = { error: "force must be a boolean" };
      response.status(400).json(body);
      return;
    }

    try {
      const result = await agentClient.ingest({ arxiv_ids, force });
      response.json(result);
    } catch (error) {
      if (error instanceof AgentServiceError) {
        sendAgentError(response, error, false);
        return;
      }
      sendUnexpectedError(response, "ingest handler", error);
      return;
    }
  });

  // Corpus endpoint: thin proxy to the agent's GET /corpus. Returns the
  // seed-corpus-union-indexed rows the sidebar and ingest page render. A
  // read endpoint, so agent failures don't get the "ingest first" hint —
  // that hint only makes sense for /api/chat, where an empty vector store
  // is the most likely cause.
  app.get("/api/corpus", async function handleCorpus(_request, response) {
    try {
      const result = await agentClient.corpus();
      response.json(result);
    } catch (error) {
      if (error instanceof AgentServiceError) {
        sendAgentError(response, error, false);
        return;
      }
      sendUnexpectedError(response, "corpus handler", error);
      return;
    }
  });

  return app;
}
