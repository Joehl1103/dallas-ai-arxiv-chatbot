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
  test("ask POSTs JSON to <baseUrl>/ask and returns the parsed result", async () => {
    const askResult = { answer: "hi [1]", sources: [] }
    const fetchMock = fetchStub(() => jsonResponse(askResult))
    vi.stubGlobal("fetch", fetchMock)

    const client = createAgentClient({ baseUrl: "http://agent:8000" })
    const result = await client.ask({ query: "What is DPR?" })

    expect(result).toEqual(askResult)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("http://agent:8000/ask")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json")
    expect(JSON.parse(init.body as string)).toEqual({ query: "What is DPR?" })
  })

  test("a trailing slash on baseUrl does not produce a double slash", async () => {
    const fetchMock = fetchStub(() => jsonResponse({ answer: "", sources: [] }))
    vi.stubGlobal("fetch", fetchMock)

    const client = createAgentClient({ baseUrl: "http://agent:8000/" })
    await client.ask({ query: "q" })

    expect(fetchMock.mock.calls[0][0]).toBe("http://agent:8000/ask")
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

  // #50: ask() accepts an optional external AbortSignal (the backend threads
  // in a signal tied to request.on('close')) and composes it with the
  // existing per-call timeout, so either one aborts the fetch to the agent.
  describe("external abort signal (#50 stop button)", () => {
    test("ask() forwards a signal to fetch when no external signal is given", async () => {
      const fetchMock = fetchStub(() => jsonResponse({ answer: "", sources: [] }))
      vi.stubGlobal("fetch", fetchMock)

      const client = createAgentClient({ baseUrl: "http://agent:8000" })
      await client.ask({ query: "q" })

      const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(init.signal).toBeInstanceOf(AbortSignal)
    })

    test("aborting the external signal aborts the fetch call", async () => {
      // A fetch stub that actually respects the signal it's given, like the
      // real fetch does — rejects with an AbortError if the signal is
      // already aborted (or becomes aborted) before the response resolves.
      const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          const signal = init?.signal
          if (signal?.aborted) {
            reject(new DOMException("aborted", "AbortError"))
            return
          }
          signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"))
          })
        })
      })
      vi.stubGlobal("fetch", fetchMock)

      const externalController = new AbortController()
      const client = createAgentClient({ baseUrl: "http://agent:8000" })
      const askPromise = client.ask({ query: "q" }, externalController.signal)

      externalController.abort()

      await expect(askPromise).rejects.toBeInstanceOf(AgentServiceError)
    })

    test("the internal timeout still aborts the fetch when no external signal fires", async () => {
      // Uses a very short timeout so the test doesn't wait for the real
      // 120s default. Proves AbortSignal.any([...]) composition didn't
      // silently drop the timeout branch.
      const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          const signal = init?.signal
          signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "TimeoutError"))
          })
        })
      })
      vi.stubGlobal("fetch", fetchMock)

      const client = createAgentClient({ baseUrl: "http://agent:8000", askTimeoutMs: 10 })
      const error = await client.ask({ query: "q" }).catch((e: unknown) => e)

      expect(error).toBeInstanceOf(AgentServiceError)
    })
  })
})
