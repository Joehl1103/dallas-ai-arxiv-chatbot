import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { askApi } from "./api";
import type { AskRequest, AskResponse } from "./types";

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
