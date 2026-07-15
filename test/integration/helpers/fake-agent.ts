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

// A canned /corpus result, shaped like the agent's GET /corpus (issue #65):
// the seed-corpus-union-indexed rows the sidebar and ingest page render.
export const FAKE_CORPUS_RESULT = {
  papers: [
    {
      arxiv_id: "2004.04906",
      title: "Dense Passage Retrieval for Open-Domain Question Answering",
      abstract: "Open-domain question answering relies on efficient passage retrieval...",
      authors: ["Vladimir Karpukhin", "Barlas Oguz"],
      published: "2020-04-10T17:59:15Z",
      indexed: true,
    },
    {
      arxiv_id: "2002.08909",
      title: "REALM: Retrieval-Augmented Language Model Pre-Training",
      abstract: "",
      authors: [],
      published: "",
      indexed: false,
    },
  ],
};

// A running fake agent: where to point AGENT_SERVICE_URL, and how to stop it.
export interface RunningFakeAgent {
  baseUrl: string;
  stop: () => Promise<void>;
}

// Start the fake agent on an ephemeral port and resolve once it is listening.
export function startFakeAgent(): Promise<RunningFakeAgent> {
  return new Promise(function executor(resolve, reject) {
    const server = http.createServer(function handle(request, response) {
      if (request.method === "POST" && request.url === "/ask") {
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(FAKE_ASK_RESULT));
        return;
      }
      if (request.method === "POST" && request.url === "/ingest") {
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(FAKE_INGEST_RESULT));
        return;
      }
      if (request.method === "GET" && request.url === "/corpus") {
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(FAKE_CORPUS_RESULT));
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
