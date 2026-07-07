import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { askApi, ingestApi, loginApi } from "./api";
import type {
  AskRequest,
  AskResponse,
  AuthUser,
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

// ---------------------------------------------------------------------------
// loginApi — username-only login (find-or-create, issue #26). The backend
// endpoint is being built separately (#28); these tests pin the contract.
// ---------------------------------------------------------------------------

const sampleLoginResponse: AuthUser = {
  id: "3f8a2c1e-0000-0000-0000-000000000000",
  username: "joe",
};

describe("loginApi", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POSTs the username as JSON to the /api/login endpoint", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(sampleLoginResponse));

    await loginApi({ username: "joe" });

    expect(fetchMock).toHaveBeenCalledOnce();
    const callArgs = fetchMock.mock.calls[0];
    const calledUrl = callArgs[0] as string;
    const calledInit = callArgs[1] as RequestInit;
    expect(calledUrl).toContain("/api/login");
    expect(calledInit.method).toBe("POST");
    expect(calledInit.headers).toMatchObject({
      "Content-Type": "application/json",
    });
    expect(JSON.parse(calledInit.body as string)).toEqual({ username: "joe" });
  });

  it("returns the parsed AuthUser JSON body", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(sampleLoginResponse));

    const result = await loginApi({ username: "joe" });

    expect(result.id).toBe(sampleLoginResponse.id);
    expect(result.username).toBe("joe");
  });

  it("throws when the response is not ok", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ error: "boom" }, 500));

    await expect(loginApi({ username: "joe" })).rejects.toThrow();
  });

  it("lets network errors propagate", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(loginApi({ username: "joe" })).rejects.toThrow(
      "Failed to fetch",
    );
  });
});
