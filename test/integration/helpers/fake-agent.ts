// Test helper: a minimal stand-in for the agent service (FastAPI), so the
// integration suite stays hermetic — no Ollama, no Qdrant, no network.
//
// It answers the two routes the backend proxies to, with bodies shaped like
// the real service's responses (agent-service/app/main.py).
//
// Two modes:
//  - Default (stateless, canned): every existing test/integration/*.test.ts
//    keeps working exactly as before — same responses, same shapes.
//  - Stateful (opt-in via `{ stateful: true }`): the e2e layer (test/e2e/)
//    needs to drive a real empty -> ingest -> populated user journey, so this
//    mode tracks which papers are actually "indexed" and lets POST /ingest
//    mutate that state, POST /ask react to it (409 when nothing is indexed),
//    and GET /corpus reflect it on the next call. One fake, one source of
//    truth — no duplicated mock between the integration and e2e suites.

import http from "node:http";

// A canned /ask result, shaped like the agent's AskResult with full citations.
export const FAKE_ASK_RESULT = {
  answer:
    "Dense passage retrieval replaces sparse retrieval with dense embeddings [1]",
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
      abstract:
        "Open-domain question answering relies on efficient passage retrieval...",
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

// The agent's real HTTP status for "no papers ingested yet" (Qdrant's
// "papers" collection has never been created). app-backend/src/server.ts
// checks specifically for 409 (isEmptyCorpusError) and turns it into its own
// user-facing 409 with the "No papers are ingested yet..." message — so the
// stateful fake must reproduce that exact status code, not just any 4xx.
const EMPTY_CORPUS_STATUS = 409;

// Options for startFakeAgent(). Everything defaults to the original,
// stateless, canned behavior so existing callers (test/integration/*) don't
// need to change anything.
export interface StartFakeAgentOptions {
  // When true, the fake tracks per-paper indexed state across requests
  // instead of always returning the same canned bodies. Used by the e2e
  // suite to drive a real empty -> ingest -> populated journey.
  stateful?: boolean;
  // Only meaningful when stateful is true. When true, every paper starts
  // already indexed (mirrors the old canned FAKE_CORPUS_RESULT's "has data"
  // shape). Defaults to false so the e2e ingest-flow spec can start from a
  // genuinely empty corpus.
  seedIndexed?: boolean;
  // TCP port to bind. Defaults to 0 (OS picks any free port) for the
  // integration suite, which only ever talks to itself via the returned
  // baseUrl. The e2e harness needs a FIXED, known port instead, because
  // Playwright's webServer config points AGENT_SERVICE_URL at it before the
  // fake agent starts (see test/e2e/helpers/serve-fake-agent.ts).
  port?: number;
}

// A running fake agent: where to point AGENT_SERVICE_URL, and how to stop it.
export interface RunningFakeAgent {
  baseUrl: string;
  stop: () => Promise<void>;
}

// Deep-clone helper for the seed papers, so each startFakeAgent() call gets
// its own independent in-memory rows to mutate (no shared mutable module
// state leaking between test files or between suites).
function cloneSeedPapers(seedIndexed: boolean) {
  return FAKE_CORPUS_RESULT.papers.map(function toMutableRow(paper) {
    return { ...paper, indexed: seedIndexed };
  });
}

// Build the request handler for stateful mode: a closure over a mutable
// `papers` array that /corpus reads, /ingest mutates, and /ask inspects.
function createStatefulHandler(seedIndexed: boolean) {
  // `papers` is reassigned by handleReset (not just mutated in place), so it
  // is declared with `let`. Every request handler reads the current binding.
  let papers = cloneSeedPapers(seedIndexed);

  // Reset corpus state back to the original seed (test-only). The e2e suite
  // shares ONE fake-agent process across every spec (a single fixed-port
  // webServer), and POST /ingest permanently mutates the in-memory `papers`
  // array. Without a reset, a spec that ingests (chat-golden-path) leaves the
  // corpus populated for the specs that require it empty (ingest-flow,
  // empty-corpus-chat), which order-dependently fails them. Each state-
  // dependent spec calls POST /reset in beforeEach to guarantee a clean,
  // empty corpus regardless of which specs ran before it.
  function handleReset(): { status: number; body: unknown } {
    papers = cloneSeedPapers(seedIndexed);
    return { status: 200, body: { reset: true } };
  }

  // Track ingest calls the same shape the real agent would echo back, but
  // built from the actual request body so a caller can assert on it.
  function handleIngest(requestBody: string): {
    status: number;
    body: unknown;
  } {
    let parsed: { arxiv_ids?: string[] } = {};
    try {
      parsed = requestBody ? JSON.parse(requestBody) : {};
    } catch {
      // Malformed JSON — treat as "no ids specified", matching the empty-body
      // default behavior rather than failing the fake.
      parsed = {};
    }

    // An empty body (or no arxiv_ids) means "ingest everything", mirroring
    // the real backend's default-seed-ids fallback described in CLAUDE.md.
    const requestedIds =
      parsed.arxiv_ids && parsed.arxiv_ids.length > 0
        ? parsed.arxiv_ids
        : papers.map(function idOf(paper) {
            return paper.arxiv_id;
          });

    const indexedIds: string[] = [];
    for (const paper of papers) {
      if (requestedIds.includes(paper.arxiv_id)) {
        paper.indexed = true;
        indexedIds.push(paper.arxiv_id);
      }
    }

    const responseBody = {
      requested: requestedIds,
      indexed: indexedIds,
      skipped_already_indexed: [],
      papers_loaded: indexedIds.length,
      total_sections: indexedIds.length * 8,
      total_chunks: indexedIds.length * 42,
      vector_size: 768,
    };
    return { status: 200, body: responseBody };
  }

  // /ask reacts to real corpus state: the canned answer once at least one
  // paper is indexed, or the agent's 409 empty-corpus error otherwise — the
  // same status the real backend's isEmptyCorpusError() checks for.
  function handleAsk(): { status: number; body: unknown } {
    const anyIndexed = papers.some(function isIndexed(paper) {
      return paper.indexed;
    });
    if (!anyIndexed) {
      return {
        status: EMPTY_CORPUS_STATUS,
        body: { detail: "No papers have been ingested yet." },
      };
    }
    return { status: 200, body: FAKE_ASK_RESULT };
  }

  // /corpus always reflects current in-memory state.
  function handleCorpus(): { status: number; body: unknown } {
    return { status: 200, body: { papers } };
  }

  return { handleIngest, handleAsk, handleCorpus, handleReset };
}

// Start the fake agent on an ephemeral port and resolve once it is listening.
export function startFakeAgent(
  options: StartFakeAgentOptions = {},
): Promise<RunningFakeAgent> {
  const stateful = options.stateful ?? false;
  const seedIndexed = options.seedIndexed ?? false;
  const port = options.port ?? 0;
  const statefulHandler = stateful ? createStatefulHandler(seedIndexed) : null;

  return new Promise(function executor(resolve, reject) {
    const server = http.createServer(function handle(request, response) {
      // POST /ask: canned answer in stateless mode; state-dependent
      // answer-or-409 in stateful mode.
      if (request.method === "POST" && request.url === "/ask") {
        if (statefulHandler) {
          const result = statefulHandler.handleAsk();
          response.statusCode = result.status;
          response.setHeader("Content-Type", "application/json");
          response.end(JSON.stringify(result.body));
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(FAKE_ASK_RESULT));
        return;
      }

      // POST /reset (stateful mode only): reset corpus state back to its
      // original seed so each e2e spec starts from a known-empty corpus. The
      // e2e suite shares one fake-agent process across all specs, so without
      // this a spec that ingests would leak populated state into later specs.
      if (request.method === "POST" && request.url === "/reset") {
        if (statefulHandler) {
          const result = statefulHandler.handleReset();
          response.statusCode = result.status;
          response.setHeader("Content-Type", "application/json");
          response.end(JSON.stringify(result.body));
          return;
        }
        // In stateless mode there is nothing to reset — respond harmlessly so
        // a mis-pointed caller gets a clear 404 rather than a hang.
        response.statusCode = 404;
        response.end(JSON.stringify({ detail: "Not Found" }));
        return;
      }

      // POST /ingest: canned summary in stateless mode; actually flips
      // requested papers to indexed in stateful mode.
      if (request.method === "POST" && request.url === "/ingest") {
        if (statefulHandler) {
          const chunks: Buffer[] = [];
          request.on("data", function onData(chunk: Buffer) {
            chunks.push(chunk);
          });
          request.on("end", function onEnd() {
            const body = Buffer.concat(chunks).toString();
            const result = statefulHandler.handleIngest(body);
            response.statusCode = result.status;
            response.setHeader("Content-Type", "application/json");
            response.end(JSON.stringify(result.body));
          });
          // If the client disconnects mid-request, the request stream emits
          // 'error'. Without a listener, that becomes an unhandled error that
          // can crash the whole fake-agent process (taking down every other
          // spec in the run). Respond 500 if we still can, then swallow it.
          request.on("error", function onRequestError(streamError: Error) {
          request.on("end", function onEnd() {
            const body = Buffer.concat(chunks).toString();
            const result = statefulHandler.handleIngest(body);
            response.statusCode = result.status;
            response.setHeader("Content-Type", "application/json");
            response.end(JSON.stringify(result.body));
          });
          request.on("error", function onStreamError() {
            if (!response.headersSent) {
              response.statusCode = 500;
              response.end();
            }
          });
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(FAKE_INGEST_RESULT));
        return;
      }

      // GET /corpus: canned rows in stateless mode; live in-memory rows in
      // stateful mode (starts all unindexed unless seedIndexed is set).
      if (request.method === "GET" && request.url === "/corpus") {
        if (statefulHandler) {
          const result = statefulHandler.handleCorpus();
          response.statusCode = result.status;
          response.setHeader("Content-Type", "application/json");
          response.end(JSON.stringify(result.body));
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(FAKE_CORPUS_RESULT));
        return;
      }

      response.statusCode = 404;
      response.end(JSON.stringify({ detail: "Not Found" }));
    });

    server.once("error", reject);

    // Port 0 asks the OS for any free port — no clash with real services.
    // The e2e harness passes a fixed `port` instead (via the runnable entry
    // test/e2e/helpers/serve-fake-agent.ts), so Playwright's webServer can
    // point AGENT_SERVICE_URL at a known address before this process starts.
    server.listen(port, function onListening() {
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
