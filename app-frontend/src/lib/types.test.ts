import { describe, it, expect } from "vitest";
import type { AskRequest, AskResponse, ChatMessage } from "./types";

describe("contract types", () => {
  it("constructs a valid AskRequest with ChatMessage history", () => {
    const userMessage: ChatMessage = {
      id: "1",
      role: "user",
      content: "hello",
      status: "done",
    };
    const request: AskRequest = {
      query: "hello",
      history: [userMessage],
      user_id: "anon",
    };
    expect(request.history[0].role).toBe("user");
    expect(request.query).toBe("hello");
    expect(request.user_id).toBe("anon");
  });

  it("constructs an AskResponse matching the backend buffered JSON shape", () => {
    const response: AskResponse = {
      answer: "DPR uses dense embeddings. [1]",
      sources: [
        {
          n: 1,
          title: "DPR",
          section: "Method",
          text: "snippet",
        },
      ],
      usage: {
        input_tokens: 0,
        output_tokens: 0,
        cost_usd: 0,
      },
      trace_id: "mock-000",
    };
    expect(response.sources[0].n).toBe(1);
    expect(response.sources[0].title).toBe("DPR");
    expect(response.answer).toContain("[1]");
    expect(response.trace_id).toBe("mock-000");
  });

  it("carries sources on an assistant ChatMessage", () => {
    const assistant: ChatMessage = {
      id: "2",
      role: "assistant",
      content: "answer text",
      status: "done",
      sources: [{ n: 1, title: "T", section: "S", text: "x" }],
    };
    expect(assistant.sources?.[0].title).toBe("T");
  });
});
