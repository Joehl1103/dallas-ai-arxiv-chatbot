// backend/src/agent-client.test.ts
import { describe, test, expect, vi, afterEach } from "vitest"
import { AgentServiceError, createAgentClient } from "./agent-client"

// Build a Response-like object the way the agent service would answer.
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

// A fetch stub whose recorded calls keep fetch's (url, init) signature, so
// tests can assert on what was sent.
function fetchStub(respond: () => Response | Promise<Response>) {
  return vi.fn(async (_url: string, _init?: RequestInit) => respond())
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("createAgentClient", () => {
  test("ask POSTs JSON to <baseUrl>/ask/unary and returns the parsed result", async () => {
    const askResult = { answer: "hi [1]", sources: [] }
    const fetchMock = fetchStub(() => jsonResponse(askResult))
    vi.stubGlobal("fetch", fetchMock)

    const client = createAgentClient({ baseUrl: "http://agent:8000" })
    const result = await client.ask({ query: "What is DPR?" })

    expect(result).toEqual(askResult)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("http://agent:8000/ask/unary")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json")
    expect(JSON.parse(init.body as string)).toEqual({ query: "What is DPR?" })
  })

  test("askStream POSTs to <baseUrl>/ask and returns the body stream", async () => {
    const sse = 'data: {"type":"done","answer":"ok","sources":[]}\n\n'
    const fetchMock = vi.fn(async () => {
      return new Response(sse, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    })
    vi.stubGlobal("fetch", fetchMock)

    const client = createAgentClient({ baseUrl: "http://agent:8000" })
    const stream = await client.askStream({ query: "What is DPR?" })
    const text = await new Response(stream).text()

    expect(text).toContain('"type":"done"')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("http://agent:8000/ask")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>)["Accept"]).toBe(
      "text/event-stream",
    )
  })

  test("a trailing slash on baseUrl does not produce a double slash", async () => {
    const fetchMock = fetchStub(() => jsonResponse({ answer: "", sources: [] }))
    vi.stubGlobal("fetch", fetchMock)

    const client = createAgentClient({ baseUrl: "http://agent:8000/" })
    await client.ask({ query: "q" })

    expect(fetchMock.mock.calls[0][0]).toBe("http://agent:8000/ask/unary")
  })

  test("ingest POSTs to <baseUrl>/ingest", async () => {
    const ingestResult = {
      requested: [],
      indexed: [],
      skipped_already_indexed: [],
      papers_loaded: 0,
      total_sections: 0,
      total_chunks: 0,
      vector_size: 768,
    }
    const fetchMock = fetchStub(() => jsonResponse(ingestResult))
    vi.stubGlobal("fetch", fetchMock)

    const client = createAgentClient({ baseUrl: "http://agent:8000" })
    const result = await client.ingest({ arxiv_ids: ["2004.04906"], force: false })

    expect(result).toEqual(ingestResult)
    expect(fetchMock.mock.calls[0][0]).toBe("http://agent:8000/ingest")
  })

  test("a non-2xx response throws AgentServiceError carrying the status and detail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ detail: "collection missing" }, 500)),
    )

    const client = createAgentClient({ baseUrl: "http://agent:8000" })
    const error = await client.ask({ query: "q" }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(AgentServiceError)
    expect((error as AgentServiceError).status).toBe(500)
    expect((error as AgentServiceError).message).toMatch(/collection missing/)
  })

  test("a fetch rejection throws AgentServiceError with no status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed")
      }),
    )

    const client = createAgentClient({ baseUrl: "http://agent:8000" })
    const error = await client.ask({ query: "q" }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(AgentServiceError)
    expect((error as AgentServiceError).status).toBeUndefined()
    expect((error as AgentServiceError).message).toMatch(/unreachable/)
  })

  describe("corpus", () => {
    test("GETs <baseUrl>/corpus and returns the parsed result", async () => {
      const corpusResult = {
        papers: [
          {
            arxiv_id: "2004.04906",
            title: "Dense Passage Retrieval",
            abstract: "abstract text",
            authors: ["Vladimir Karpukhin"],
            published: "2020-04-10T17:59:15Z",
            indexed: true,
          },
        ],
      }
      const fetchMock = fetchStub(() => jsonResponse(corpusResult))
      vi.stubGlobal("fetch", fetchMock)

      const client = createAgentClient({ baseUrl: "http://agent:8000" })
      const result = await client.corpus()

      expect(result).toEqual(corpusResult)
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe("http://agent:8000/corpus")
      expect(init.method).toBe("GET")
    })

    test("a trailing slash on baseUrl does not produce a double slash", async () => {
      const fetchMock = fetchStub(() => jsonResponse({ papers: [] }))
      vi.stubGlobal("fetch", fetchMock)

      const client = createAgentClient({ baseUrl: "http://agent:8000/" })
      await client.corpus()

      expect(fetchMock.mock.calls[0][0]).toBe("http://agent:8000/corpus")
    })

    test("a non-2xx response throws AgentServiceError carrying the status and detail", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => jsonResponse({ detail: "arxiv unreachable" }, 500)),
      )

      const client = createAgentClient({ baseUrl: "http://agent:8000" })
      const error = await client.corpus().catch((e: unknown) => e)

      expect(error).toBeInstanceOf(AgentServiceError)
      expect((error as AgentServiceError).status).toBe(500)
      expect((error as AgentServiceError).message).toMatch(/arxiv unreachable/)
    })

    test("a fetch rejection throws AgentServiceError with no status", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          throw new TypeError("fetch failed")
        }),
      )

      const client = createAgentClient({ baseUrl: "http://agent:8000" })
      const error = await client.corpus().catch((e: unknown) => e)

      expect(error).toBeInstanceOf(AgentServiceError)
      expect((error as AgentServiceError).status).toBeUndefined()
      expect((error as AgentServiceError).message).toMatch(/unreachable/)
    })
  })
})
