import { describe, it, expect } from "vitest";
import type { AskRequest, ChatMessage } from "./types";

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
});
