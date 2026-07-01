import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { askApi } from "./api";
import type { AskRequest } from "./types";

const sampleRequest: AskRequest = {
  query: "what is RAG?",
  history: [],
  user_id: "anon",
};

describe("askApi", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POSTs the request body as JSON to the /ask endpoint", async () => {
    const okResponse = new Response("ok", { status: 200 });
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(okResponse);

    await askApi(sampleRequest);

    expect(fetchMock).toHaveBeenCalledOnce();
    const callArgs = fetchMock.mock.calls[0];
    const calledUrl = callArgs[0] as string;
    const calledInit = callArgs[1] as RequestInit;
    expect(calledUrl).toContain("/ask");
    expect(calledInit.method).toBe("POST");
    expect(calledInit.headers).toMatchObject({
      "Content-Type": "application/json",
    });
    expect(JSON.parse(calledInit.body as string)).toMatchObject({
      query: "what is RAG?",
      user_id: "anon",
    });
  });

  it("throws when the response is not ok", async () => {
    const errorResponse = new Response("nope", { status: 502 });
    vi.mocked(fetch).mockResolvedValue(errorResponse);

    await expect(askApi(sampleRequest)).rejects.toThrow();
  });

  it("lets network errors propagate", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(askApi(sampleRequest)).rejects.toThrow("Failed to fetch");
  });
});
