// Test helper: a minimal stand-in for the agent service (FastAPI), so the
// integration suite stays hermetic — no Ollama, no Qdrant, no network.
//
// It answers the two routes the backend proxies to, with bodies shaped like
// the real service's responses (agent-service/app/main.py).

import http from "node:http";

// A canned /ask result, shaped like the agent's AskResult with full citations.
export const FAKE_ASK_RESULT = {
  answer: "Dense passage retrieval replaces sparse retrieval with dense embeddings [1]",
  sources: [
    {
      n: 1,
      chunk_id: "fake-chunk-1",
      score: 0.91,
      title: "Dense Passage Retrieval for Open-Domain Question Answering",
      arxiv_id: "2004.04906",
      section: "Method",
      chunk_index: 2,
      text: "DPR learns dense embeddings for questions and passages...",
    },
  ],
};

// A canned /ask result for a greeting / generic message, mirroring the real
// agent's Gate 1 (agent-service/app/agents/gate.py + main.py): a generic reply
// with NO sources, short-circuiting before retrieval.
export const FAKE_GREETING_RESULT = {
  answer:
    "Hello! I'm your research paper assistant. I can answer questions about the " +
    "papers in your library, with citations to the exact sections.",
  sources: [],
};

// Greeting heuristic mirroring the agent's Gate 1: a short, non-question
// message containing a greeting word gets the generic reply.
const GREETING_WORDS = new Set([
  "hi",
  "hello",
  "hey",
  "thanks",
  "thank",
  "bye",
  "goodbye",
  "yo",
  "greetings",
]);

function isGreeting(query: string): boolean {
  const text = query.trim().toLowerCase();
  if (text.length >= 50 || text.includes("?")) {
    return false;
  }
  const words = text.split(/\s+/).map((w) => w.replace(/^[^\w]+|[^\w]+$/g, ""));
  return words.some((w) => GREETING_WORDS.has(w));
}

// A canned /ingest result, shaped like the agent's ingest pipeline summary.
export const FAKE_INGEST_RESULT = {
  requested: ["2004.04906"],
  indexed: ["2004.04906"],
  skipped_already_indexed: [],
  papers_loaded: 1,
  total_sections: 8,
  total_chunks: 42,
  vector_size: 768,
};

// A running fake agent: where to point AGENT_SERVICE_URL, and how to stop it.
export interface RunningFakeAgent {
  baseUrl: string;
  stop: () => Promise<void>;
}

// Options to simulate agent-side failures. `askStatus` + `askDetail` make /ask
// respond like the real agent's error path — e.g. a 503 with a FastAPI
// `{ detail }` body when Ollama is unreachable.
export interface FakeAgentOptions {
  askStatus?: number;
  askDetail?: string;
}

// Start the fake agent on an ephemeral port and resolve once it is listening.
export function startFakeAgent(
  options: FakeAgentOptions = {},
): Promise<RunningFakeAgent> {
  return new Promise(function executor(resolve, reject) {
    const server = http.createServer(function handle(request, response) {
      if (request.method === "POST" && request.url === "/ask") {
        // Read the body so we can branch on greeting vs. real question, just
        // like the agent's Gate 1 does.
        let raw = "";
        request.on("data", (chunk) => {
          raw += chunk;
        });
        request.on("end", () => {
          response.setHeader("Content-Type", "application/json");
          // Simulated failure: reply with a FastAPI-shaped error body.
          if (options.askStatus && options.askStatus >= 400) {
            response.statusCode = options.askStatus;
            response.end(JSON.stringify({ detail: options.askDetail ?? "error" }));
            return;
          }
          let query = "";
          try {
            query = String(JSON.parse(raw || "{}").query ?? "");
          } catch {
            query = "";
          }
          const result = isGreeting(query) ? FAKE_GREETING_RESULT : FAKE_ASK_RESULT;
          response.end(JSON.stringify(result));
        });
        return;
      }
      if (request.method === "POST" && request.url === "/ingest") {
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(FAKE_INGEST_RESULT));
        return;
      }
      response.statusCode = 404;
      response.end(JSON.stringify({ detail: "Not Found" }));
    });

    server.once("error", reject);

    // Port 0 asks the OS for any free port — no clash with real services.
    server.listen(0, function onListening() {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("fake agent did not bind a TCP port"));
        return;
      }
      resolve({
        baseUrl: `http://localhost:${address.port}`,
        stop: function stop() {
          return new Promise(function onStop(resolveStop, rejectStop) {
            server.close(function onClosed(error) {
              if (error) {
                rejectStop(error);
                return;
              }
              resolveStop();
            });
          });
        },
      });
    });
  });
}
