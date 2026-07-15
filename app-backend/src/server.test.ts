// backend/src/server.test.ts
import { describe, test, expect } from "vitest";
import request from "supertest";
import { createApp } from "./server";
import {
  AgentServiceError,
  type AgentAskResult,
  type AgentClient,
  type AgentCorpusResult,
  type AgentIngestResult,
  type AgentSourceCitation,
} from "./agent-client";
import {
  createInMemoryExchangeStore,
  type ExchangeStore,
} from "./exchange-store";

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
};

const AGENT_ASK_RESULT: AgentAskResult = {
  answer: "DPR replaces sparse retrieval with dense embeddings [1]",
  sources: [AGENT_CITATION],
};

const AGENT_INGEST_RESULT: AgentIngestResult = {
  requested: ["2004.04906"],
  indexed: ["2004.04906"],
  skipped_already_indexed: [],
  papers_loaded: 1,
  total_sections: 8,
  total_chunks: 42,
  vector_size: 768,
};

const AGENT_CORPUS_RESULT: AgentCorpusResult = {
  papers: [
    {
      arxiv_id: "2004.04906",
      title: "Dense Passage Retrieval for Open-Domain Question Answering",
      abstract: "Open-domain question answering relies on efficient passage retrieval...",
      authors: ["Vladimir Karpukhin", "Barlas Oguz"],
      published: "2020-04-10T17:59:15Z",
      indexed: true,
    },
  ],
};

// Hand-rolled fake agent client: records calls, returns canned results, and
// can be flipped to throw — no mocking library needed.
function createFakeAgentClient(overrides?: Partial<AgentClient>) {
  const calls: { ask: unknown[]; ingest: unknown[]; corpus: number } = {
    ask: [],
    ingest: [],
    corpus: 0,
  };
  const client: AgentClient = {
    async ask(req) {
      calls.ask.push(req);
      return AGENT_ASK_RESULT;
    },
    async askStream(req) {
      calls.ask.push({ ...req, stream: true });
      const sse = [
        `data: ${JSON.stringify({ type: "status", phase: "retrieving" })}\n\n`,
        `data: ${JSON.stringify({ type: "token", text: "DPR " })}\n\n`,
        `data: ${JSON.stringify({
          type: "done",
          answer: AGENT_ASK_RESULT.answer,
          sources: AGENT_ASK_RESULT.sources,
        })}\n\n`,
      ].join("");
      const bytes = new TextEncoder().encode(sse);
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });
    },
    async ingest(req) {
      calls.ingest.push(req);
      return AGENT_INGEST_RESULT;
    },
    async corpus() {
      calls.corpus += 1;
      return AGENT_CORPUS_RESULT;
    },
    ...overrides,
  };
  return { client, calls };
}

function buildApp(
  overrides?: Partial<AgentClient>,
  exchangeStoreOverride?: ExchangeStore,
) {
  const { client, calls } = createFakeAgentClient(overrides);
  const exchangeStore = exchangeStoreOverride ?? createInMemoryExchangeStore();
  const app = createApp({ agentClient: client, exchangeStore });
  return { app, calls, exchangeStore };
}

describe("backend routes", () => {
  describe("GET /health", () => {
    test("returns 200 and { status: 'ok' } — proves the server boots", async () => {
      const { app } = buildApp();
      const response = await request(app).get("/health");

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: "ok" });
    });
  });

  describe("POST /api/chat", () => {
    test("forwards the query to the agent and returns the contract shape", async () => {
      const { app, calls } = buildApp();
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "What is DPR?", history: [], user_id: "anon" });

      expect(response.status).toBe(200);
      // Only the query is forwarded; history is agent-side future work.
      expect(calls.ask).toEqual([{ query: "What is DPR?" }]);
      expect(response.body.answer).toBe(AGENT_ASK_RESULT.answer);
      // Sources are narrowed to the contract's four fields.
      expect(response.body.sources).toEqual([
        { n: 1, title: "DPR", section: "Method", text: AGENT_CITATION.text },
      ]);
      // Usage is zeroed until the agent reports real token accounting.
      expect(response.body.usage).toEqual({
        input_tokens: 0,
        output_tokens: 0,
        cost_usd: 0,
      });
      expect(response.body.trace_id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
    });

    test("creates an exchange retrievable by trace_id, keeping full citations", async () => {
      const { app, exchangeStore } = buildApp();
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "What is DPR?", user_id: "user-7" });

      const exchange = await exchangeStore.get(response.body.trace_id);
      expect(exchange).toBeDefined();
      expect(exchange?.query).toBe("What is DPR?");
      expect(exchange?.answer).toBe(AGENT_ASK_RESULT.answer);
      expect(exchange?.user_id).toBe("user-7");
      // The stored exchange keeps the agent's full citation, not the
      // narrowed HTTP shape.
      expect(exchange?.sources).toEqual([AGENT_CITATION]);
    });

    test("defaults user_id to 'anon' when absent", async () => {
      const { app, exchangeStore } = buildApp();
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "hi" });

      const exchange = await exchangeStore.get(response.body.trace_id);
      expect(exchange?.user_id).toBe("anon");
    });

    test("returns 400 when query is missing or empty", async () => {
      const { app, calls } = buildApp();

      const missing = await request(app).post("/api/chat").send({});
      expect(missing.status).toBe(400);
      expect(missing.body.error).toMatch(/query/);

      const empty = await request(app).post("/api/chat").send({ query: "   " });
      expect(empty.status).toBe(400);

      expect(calls.ask).toEqual([]);
    });

    test("maps an agent 5xx to 502 with the ingest hint", async () => {
      const { app } = buildApp({
        async ask() {
          throw new AgentServiceError(
            "agent service responded 500 on /ask: boom",
            500,
          );
        },
      });
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "hi" });

      expect(response.status).toBe(502);
      expect(response.body.error).toMatch(/500/);
      expect(response.body.hint).toMatch(/POST \/api\/ingest/);
    });

    test("maps a network failure to 502 with the ingest hint", async () => {
      const { app } = buildApp({
        async ask() {
          throw new AgentServiceError(
            "agent service unreachable at http://x/ask: refused",
          );
        },
      });
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "hi" });

      expect(response.status).toBe(502);
      expect(response.body.hint).toMatch(/ingest/);
    });

    test("omits the hint on an agent 4xx — not an ingestion problem", async () => {
      const { app } = buildApp({
        async ask() {
          throw new AgentServiceError(
            "agent service responded 422 on /ask: bad",
            422,
          );
        },
      });
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "hi" });

      expect(response.status).toBe(502);
      expect(response.body.hint).toBeUndefined();
    });

    test("returns 500 without leaking a stack trace when the store fails to persist", async () => {
      const failingStore: ExchangeStore = {
        async create() {
          throw new Error("connection refused");
        },
        async get() {
          return undefined;
        },
        async list() {
          return [];
        },
      };
      const { app } = buildApp(undefined, failingStore);
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "hi" });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: "Failed to save chat exchange" });
    });

    test("returns a JSON 500 (not HTML) when the agent client throws an unexpected error", async () => {
      const { app } = buildApp({
        async ask() {
          // A non-AgentServiceError — a bug or unexpected runtime failure.
          throw new Error("boom");
        },
      });
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "hi" });

      expect(response.status).toBe(500);
      // Must stay in the JSON ErrorResponse shape, not fall through to
      // Express's default HTML error page.
      expect(response.headers["content-type"]).toMatch(/application\/json/);
      expect(response.body).toEqual({ error: "Internal server error" });
    });

    test("sends a CORS header so a cross-origin browser can read it", async () => {
      const { app } = buildApp();
      const response = await request(app)
        .post("/api/chat")
        .set("Origin", "http://localhost:5173")
        .send({ query: "hi" });

      expect(response.headers["access-control-allow-origin"]).toBe("*");
    });
  });

  describe("POST /api/chat/stream", () => {
    test("proxies SSE events and appends meta with trace_id after done", async () => {
      const { app, calls, exchangeStore } = buildApp();
      const response = await request(app)
        .post("/api/chat/stream")
        .send({ query: "What is DPR?", user_id: "anon" });

      expect(response.status).toBe(200);
      expect(response.headers["content-type"]).toMatch(/text\/event-stream/);
      expect(calls.ask).toEqual([{ query: "What is DPR?", stream: true }]);

      expect(response.text).toContain('"type":"status"');
      expect(response.text).toContain('"type":"token"');
      expect(response.text).toContain('"type":"done"');
      expect(response.text).toContain('"type":"meta"');
      expect(response.text).toContain("trace_id");

      const exchanges = await exchangeStore.list();
      expect(exchanges).toHaveLength(1);
      expect(exchanges[0]?.answer).toBe(AGENT_ASK_RESULT.answer);
    });

    test("returns 400 JSON (not SSE) when query is empty", async () => {
      const { app } = buildApp();
      const response = await request(app)
        .post("/api/chat/stream")
        .send({ query: "" });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/query/i);
    });

    test("maps agent stream failure to 502 JSON", async () => {
      const { app } = buildApp({
        async askStream() {
          throw new AgentServiceError("agent down", 500);
        },
      });
      const response = await request(app)
        .post("/api/chat/stream")
        .send({ query: "What is DPR?" });

      expect(response.status).toBe(502);
      expect(response.body.error).toBe("agent down");
    });
  });

  describe("POST /api/ingest", () => {
    test("forwards arxiv_ids and force, echoing the agent result", async () => {
      const { app, calls } = buildApp();
      const response = await request(app)
        .post("/api/ingest")
        .send({ arxiv_ids: ["2004.04906"], force: true });

      expect(response.status).toBe(200);
      expect(calls.ingest).toEqual([
        { arxiv_ids: ["2004.04906"], force: true },
      ]);
      expect(response.body).toEqual(AGENT_INGEST_RESULT);
    });

    test("empty body forwards no ids so the agent's defaults apply", async () => {
      const { app, calls } = buildApp();
      const response = await request(app).post("/api/ingest").send({});

      expect(response.status).toBe(200);
      expect(calls.ingest).toEqual([
        { arxiv_ids: undefined, force: undefined },
      ]);
    });

    test("returns 400 when arxiv_ids is not an array of non-empty strings", async () => {
      const { app, calls } = buildApp();

      const notArray = await request(app)
        .post("/api/ingest")
        .send({ arxiv_ids: "2004.04906" });
      expect(notArray.status).toBe(400);
      expect(notArray.body.error).toMatch(/arxiv_ids/);

      const emptyString = await request(app)
        .post("/api/ingest")
        .send({ arxiv_ids: [""] });
      expect(emptyString.status).toBe(400);

      expect(calls.ingest).toEqual([]);
    });

    test("returns 400 when force is not a boolean", async () => {
      const { app } = buildApp();
      const response = await request(app)
        .post("/api/ingest")
        .send({ force: "yes" });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/force/);
    });

    test("maps an agent failure to 502 without the ingest hint", async () => {
      const { app } = buildApp({
        async ingest() {
          throw new AgentServiceError(
            "agent service unreachable at http://x/ingest: refused",
          );
        },
      });
      const response = await request(app).post("/api/ingest").send({});

      expect(response.status).toBe(502);
      expect(response.body.hint).toBeUndefined();
    });
  });

  describe("GET /api/corpus", () => {
    test("proxies the agent's corpus result verbatim", async () => {
      const { app, calls } = buildApp();
      const response = await request(app).get("/api/corpus");

      expect(response.status).toBe(200);
      expect(calls.corpus).toBe(1);
      expect(response.body).toEqual(AGENT_CORPUS_RESULT);
    });

    test("maps an agent 5xx to 502 without the ingest hint — /corpus is a read, not an ingest problem", async () => {
      const { app } = buildApp({
        async corpus() {
          throw new AgentServiceError(
            "agent service responded 500 on /corpus: boom",
            500,
          );
        },
      });
      const response = await request(app).get("/api/corpus");

      expect(response.status).toBe(502);
      expect(response.body.error).toMatch(/500/);
      expect(response.body.hint).toBeUndefined();
    });

    test("maps a network failure to 502", async () => {
      const { app } = buildApp({
        async corpus() {
          throw new AgentServiceError(
            "agent service unreachable at http://x/corpus: refused",
          );
        },
      });
      const response = await request(app).get("/api/corpus");

      expect(response.status).toBe(502);
      expect(response.body.error).toMatch(/unreachable/);
    });
  });
});
