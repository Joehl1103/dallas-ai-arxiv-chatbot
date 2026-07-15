import { describe, it, expect } from "vitest";
import { consumeSseBuffer } from "./sse";

describe("consumeSseBuffer", () => {
  it("parses complete data events and leaves a partial tail", () => {
    const { events, rest } = consumeSseBuffer(
      'data: {"type":"token","text":"Hi"}\n\ndata: {"type":"don',
    );
    expect(events).toEqual([{ type: "token", text: "Hi" }]);
    expect(rest).toBe('data: {"type":"don');
  });

  it("parses multiple events in one chunk", () => {
    const chunk =
      'data: {"type":"status","phase":"generating"}\n\n' +
      'data: {"type":"token","text":"A"}\n\n' +
      'data: {"type":"done","answer":"A","sources":[]}\n\n';
    const { events, rest } = consumeSseBuffer(chunk);
    expect(events.map((e) => e.type)).toEqual(["status", "token", "done"]);
    expect(rest).toBe("");
  });
});
