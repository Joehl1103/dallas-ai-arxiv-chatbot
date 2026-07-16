import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { askApi, ingestApi, fetchCorpus } from "./api";
import type {
  AskRequest,
  AskResponse,
  CorpusResponse,
  IngestRequest,
  IngestResponse,
} from "./types";

const sampleRequest: AskRequest = {
  query: "what is RAG?",
  history: [],
  user_id: "anon",
};

// A minimal well-formed backend response body, matching the mock the backend
// returns from POST /api/chat.
const sampleResponse: AskResponse = {
  answer: "RAG retrieves then generates. [1]",
  sources: [{ n: 1, title: "RAG", section: "Intro", text: "..." }],
  usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
  trace_id: "mock-000",
};

// Build a Response whose JSON body is the given object.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("askApi", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POSTs the request body as JSON to the /api/chat endpoint", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(sampleResponse));

    await askApi(sampleRequest);

    expect(fetchMock).toHaveBeenCalledOnce();
    const callArgs = fetchMock.mock.calls[0];
    const calledUrl = callArgs[0] as string;
    const calledInit = callArgs[1] as RequestInit;
    expect(calledUrl).toContain("/api/chat");
    expect(calledInit.method).toBe("POST");
    expect(calledInit.headers).toMatchObject({
      "Content-Type": "application/json",
    });
    expect(JSON.parse(calledInit.body as string)).toMatchObject({
      query: "what is RAG?",
      user_id: "anon",
    });
  });

  it("returns the parsed AskResponse JSON body", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(sampleResponse));

    const result = await askApi(sampleRequest);

    expect(result.answer).toBe(sampleResponse.answer);
    expect(result.sources[0].title).toBe("RAG");
    expect(result.trace_id).toBe("mock-000");
  });

  it("throws when the response is not ok", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({}, 502));

    await expect(askApi(sampleRequest)).rejects.toThrow();
  });

  it("throws with the backend's specific error message when the body has one", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        {
          error:
            "No papers are ingested yet. Ingest the corpus on the Sources page before asking questions.",
        },
        409,
      ),
    );

    await expect(askApi(sampleRequest)).rejects.toThrow(
      "No papers are ingested yet. Ingest the corpus on the Sources page before asking questions.",
    );
  });

  it("falls back to the status message when the error body has no error field", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({}, 502));

    await expect(askApi(sampleRequest)).rejects.toThrow(
      "Backend responded with status 502",
    );
  });

  it("falls back to the status message when the error body is not JSON", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response("not json", { status: 500 }),
    );

    await expect(askApi(sampleRequest)).rejects.toThrow(
      "Backend responded with status 500",
    );
  });

  it("lets network errors propagate", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(askApi(sampleRequest)).rejects.toThrow("Failed to fetch");
  });
});

const sampleIngestRequest: IngestRequest = {
  arxiv_ids: ["2004.04906", "2005.11401"],
};

// A minimal well-formed ingest result, matching what the backend echoes from
// the agent service's POST /ingest.
const sampleIngestResponse: IngestResponse = {
  requested: ["2004.04906", "2005.11401"],
  indexed: ["2005.11401"],
  skipped_already_indexed: ["2004.04906"],
  papers_loaded: 1,
  total_sections: 8,
  total_chunks: 42,
  vector_size: 768,
};

describe("ingestApi", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POSTs the request body as JSON to the /api/ingest endpoint", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(sampleIngestResponse));

    await ingestApi(sampleIngestRequest);

    expect(fetchMock).toHaveBeenCalledOnce();
    const callArgs = fetchMock.mock.calls[0];
    const calledUrl = callArgs[0] as string;
    const calledInit = callArgs[1] as RequestInit;
    expect(calledUrl).toContain("/api/ingest");
    expect(calledInit.method).toBe("POST");
    expect(calledInit.headers).toMatchObject({
      "Content-Type": "application/json",
    });
    expect(JSON.parse(calledInit.body as string)).toMatchObject({
      arxiv_ids: ["2004.04906", "2005.11401"],
    });
  });

  it("returns the parsed IngestResponse JSON body", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(sampleIngestResponse));

    const result = await ingestApi(sampleIngestRequest);

    expect(result.indexed).toEqual(["2005.11401"]);
    expect(result.skipped_already_indexed).toEqual(["2004.04906"]);
    expect(result.total_chunks).toBe(42);
  });

  it("throws when the response is not ok", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ error: "boom" }, 502));

    await expect(ingestApi(sampleIngestRequest)).rejects.toThrow();
  });

  it("lets network errors propagate", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(ingestApi(sampleIngestRequest)).rejects.toThrow(
      "Failed to fetch",
    );
  });
});

// A minimal well-formed corpus response, matching what the backend proxies
// verbatim from the agent's GET /corpus.
const sampleCorpusResponse: CorpusResponse = {
  papers: [
    {
      arxiv_id: "2004.04906",
      title: "Dense Passage Retrieval for Open-Domain Question Answering",
      abstract:
        "Open-domain question answering relies on efficient passage retrieval.",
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

describe("fetchCorpus", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("GETs the /api/corpus endpoint", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(sampleCorpusResponse));

    await fetchCorpus();

    expect(fetchMock).toHaveBeenCalledOnce();
    const callArgs = fetchMock.mock.calls[0];
    const calledUrl = callArgs[0] as string;
    const calledInit = callArgs[1] as RequestInit | undefined;
    expect(calledUrl).toContain("/api/corpus");
    expect(calledInit?.method ?? "GET").toBe("GET");
  });

  it("returns the parsed CorpusResponse JSON body", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(sampleCorpusResponse));

    const result = await fetchCorpus();

    expect(result.papers).toHaveLength(2);
    expect(result.papers[0].arxiv_id).toBe("2004.04906");
    expect(result.papers[0].indexed).toBe(true);
    expect(result.papers[1].indexed).toBe(false);
  });

  it("throws when the response is not ok", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({}, 502));

    await expect(fetchCorpus()).rejects.toThrow();
  });

  it("lets network errors propagate", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(fetchCorpus()).rejects.toThrow("Failed to fetch");
  });
});
