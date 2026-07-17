// backend/src/server.ts
import express, { type Express, type Response } from "express";
import cors from "cors";
import { AgentServiceError, type AgentClient } from "./agent-client";
import type { ExchangeStore } from "./exchange-store";
import type { AskResponse, ErrorResponse } from "./types";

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

// The agent service returns 409 specifically when the Qdrant "papers"
// collection has never been ingested (distinct from a 502 upstream failure).
// The frontend needs a stable, chat-renderable message pointing the user at
// the Sources page — a location the agent service can't know about — so the
// backend owns this wording rather than forwarding the agent's raw `detail`.
const EMPTY_CORPUS_MESSAGE =
  "No papers are ingested yet. Ingest the corpus on the Sources page before asking questions.";

// True when the agent's error means "no papers ingested yet" (HTTP 409).
// Kept as a small named check so the chat handler's catch block reads as a
// clear if/else rather than an inline status comparison.
function isEmptyCorpusError(error: AgentServiceError): boolean {
  return error.status === 409;
}

// Respond with the distinct empty-corpus error: HTTP 409 and a specific,
// user-facing message. Deliberately bypasses sendAgentError — this is not
// the generic "upstream agent failed" case, so it must not get folded into
// the 502 + ingest-hint path used for 5xx/network failures.
function sendEmptyCorpusError(response: Response) {
  const body: ErrorResponse = { error: EMPTY_CORPUS_MESSAGE };
  response.status(409).json(body);
}

// The agent's Deep Agent graph (agent-service/agentic_rag/) can finish a run
// without ever calling the corpus RAG tool — e.g. the model decided the
// question didn't need retrieval. The agent service reports this as a 502
// whose `detail` starts with this exact prefix (see
// agent-service/agentic_rag/invoke.py, AgentSkippedRagError). The raw detail
// is developer-facing ("Deep Agent graph did not produce a valid
// answer_corpus_question result for query: '...'"), so — same reasoning as
// the empty-corpus 409 above — the backend substitutes its own user-facing
// wording rather than forwarding the agent's raw text to the chat UI.
const SKIPPED_RAG_MESSAGE =
  "I couldn't ground an answer in the corpus for that question. Try rephrasing it to be more specific about the papers.";

// The exact prefix the agent service uses for a skipped-RAG 502's `detail`
// field. Matched via startsWith() rather than an exact-equality check, since
// the rest of the detail string carries the specific query that was asked.
const SKIPPED_RAG_DETAIL_PREFIX =
  "Agent did not answer via the corpus RAG tool:";

// True when the agent's error means "the graph finished without calling the
// corpus RAG tool" (HTTP 502 with the specific detail prefix above). Matching
// on `error.detail` (the agent's raw JSON field) rather than the composed
// `message` keeps this check independent of the message's exact formatting.
function isSkippedRagError(error: AgentServiceError): boolean {
  if (error.status !== 502) {
    return false;
  }
  if (error.detail === undefined) {
    return false;
  }
  return error.detail.startsWith(SKIPPED_RAG_DETAIL_PREFIX);
}

// Respond with the distinct skipped-RAG error: still HTTP 502 (the agent did
// fail to answer), but with the friendly message instead of the agent's raw
// developer-facing detail, and no ingest hint — ingesting more papers won't
// fix a case where the model chose not to call the RAG tool at all.
function sendSkippedRagError(response: Response) {
  const body: ErrorResponse = { error: SKIPPED_RAG_MESSAGE };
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
        // Check the empty-corpus case first — it needs a distinct 409 with
        // a specific message, not the generic 502 upstream-failure path.
        if (isEmptyCorpusError(error)) {
          sendEmptyCorpusError(response);
          return;
        }
        // Next check the skipped-RAG case — also a 502, but with its own
        // friendly wording instead of the generic upstream-failure path.
        if (isSkippedRagError(error)) {
          sendSkippedRagError(response);
          return;
        }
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
