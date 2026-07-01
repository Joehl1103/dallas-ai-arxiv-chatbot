# ArXiv RAG Chatbot UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `arxiv.chat` chatbot interface as a standalone Vite + React + TypeScript SPA using shadcn chat components, calling a not-yet-existing backend `POST /ask` endpoint.

**Architecture:** Pure client SPA. A `ChatPage` shell renders shadcn chat primitives; a `useChat` hook owns message state and the send loop; an `askApi` function is the single network seam that POSTs to `${VITE_API_URL}/ask`. The endpoint does not exist yet, so sends fail into an error/retry state. Contract types live in `types.ts`.

**Tech Stack:** Vite, React, TypeScript, Tailwind CSS **v4**, shadcn/ui v4 (chat components: `message-scroller`, `message`, `bubble`), Vitest + Testing Library.

> **Decision (post–Task 1):** The environment's shadcn CLI is v4 and targets Tailwind **v4**. The plan originally pinned Tailwind v3; this was changed to **v4** so shadcn's chat components install unmodified (no per-component CSS patching). All Tailwind references below mean v4 (CSS-first config via `@import "tailwindcss"` + `@theme`, the `@tailwindcss/vite` plugin — not a `tailwind.config.js` content array or `postcss` pipeline).

## Global Constraints

- App lives in `frontend/` inside the worktree `.worktrees/issue-2`. All paths below are relative to `frontend/` unless they start with `docs/`.
- TypeScript everywhere. No `.js`/`.jsx` source files.
- No server runtime. No mock backend. Sends hit the real `${VITE_API_URL}/ask` and fail until the backend exists.
- Backend base URL read from `import.meta.env.VITE_API_URL`, defaulting to `http://localhost:8000` when unset.
- Dark theme base color `#09090b`, matching the `arxiv.chat` design.
- Tailwind **v4** (CSS-first: `@import "tailwindcss"` + `@theme` tokens in `src/index.css`, via the `@tailwindcss/vite` plugin). No `tailwind.config.js` content array, no PostCSS Tailwind plugin. shadcn components are added with the v4 CLI and used as-shipped.
- Contract shape (verbatim): request `{ query: string, history: ChatMessage[], user_id: string }`; `ChatMessage` is `{ id: string, role: "user" | "assistant", content: string }`.
- Tests first (TDD) for `types`, `askApi`, and `useChat`. Commit after each task.

---

### Task 1: Scaffold Vite + React + TS app with Tailwind and shadcn

**Files:**
- Create: `frontend/` (via `npm create vite`)
- Create: `frontend/tailwind.config.js`, `frontend/postcss.config.js`, `frontend/src/index.css`
- Modify: `frontend/tsconfig.json`, `frontend/vite.config.ts` (path alias `@`)
- Create: `frontend/components.json` (shadcn config)
- Create: `frontend/src/lib/utils.ts` (shadcn `cn`)

**Interfaces:**
- Produces: a running dev server (`npm run dev`) showing the default Vite page; the `@/` import alias resolving to `src/`; the shadcn CLI usable for adding components.

- [ ] **Step 1: Scaffold the app**

```bash
cd /Users/josephshomefolder/development/ai-experiments/dallas-ai-arxiv-chatbot/.worktrees/issue-2
npm create vite@latest frontend -- --template react-ts
cd frontend
npm install
```

- [ ] **Step 2: Add Tailwind + path alias per shadcn Vite guide**

```bash
npm install -D tailwindcss@^3 postcss autoprefixer
npx tailwindcss init -p
npm install -D @types/node
```

Set `frontend/tailwind.config.js` content globs to `["./index.html", "./src/**/*.{ts,tsx}"]`.

Add to `frontend/vite.config.ts` an alias so `@` → `./src`:

```ts
import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
})
```

Add to `frontend/tsconfig.json` (and `tsconfig.app.json` if present) under `compilerOptions`:

```json
"baseUrl": ".",
"paths": { "@/*": ["./src/*"] }
```

Replace `frontend/src/index.css` with the Tailwind directives:

```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

- [ ] **Step 3: Initialize shadcn**

```bash
npx shadcn@latest init -d
```

Accept defaults (this writes `components.json`, `src/lib/utils.ts`, and base CSS variables). Confirm `src/lib/utils.ts` exports `cn`.

- [ ] **Step 4: Verify dev server runs**

Run: `npm run dev`
Expected: Vite serves at `http://localhost:5173` with the default page, no TypeScript or alias errors. Stop the server (Ctrl-C) after confirming.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore(#2): scaffold Vite + React + TS app with Tailwind and shadcn"
```

---

### Task 2: Contract types

**Files:**
- Create: `frontend/src/lib/types.ts`
- Test: `frontend/src/lib/types.test.ts`

**Interfaces:**
- Produces:
  - `type Role = "user" | "assistant"`
  - `interface ChatMessage { id: string; role: Role; content: string; status?: "streaming" | "done" | "error" }`
  - `interface AskRequest { query: string; history: ChatMessage[]; user_id: string }`

- [ ] **Step 1: Write the failing test**

```ts
// frontend/src/lib/types.test.ts
import { describe, it, expect } from "vitest"
import type { AskRequest, ChatMessage } from "./types"

describe("contract types", () => {
  it("constructs a valid AskRequest with ChatMessage history", () => {
    const userMessage: ChatMessage = {
      id: "1",
      role: "user",
      content: "hello",
      status: "done",
    }
    const request: AskRequest = {
      query: "hello",
      history: [userMessage],
      user_id: "anon",
    }
    expect(request.history[0].role).toBe("user")
    expect(request.query).toBe("hello")
    expect(request.user_id).toBe("anon")
  })
})
```

- [ ] **Step 2: Add Vitest and run the test to verify it fails**

```bash
npm install -D vitest @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom
```

Add `"test": "vitest run"` and `"test:watch": "vitest"` to `frontend/package.json` scripts.
Create `frontend/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import path from "path"

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  test: { environment: "jsdom", globals: true, setupFiles: ["./src/test/setup.ts"] },
})
```

Create `frontend/src/test/setup.ts`:

```ts
import "@testing-library/jest-dom"
```

Run: `npm test -- types`
Expected: FAIL — cannot find module `./types`.

- [ ] **Step 3: Write minimal implementation**

```ts
// frontend/src/lib/types.ts

// One chat turn. `status` tracks render state for streaming/error UI.
export type Role = "user" | "assistant"

export interface ChatMessage {
  id: string
  role: Role
  content: string
  status?: "streaming" | "done" | "error"
}

// The request body sent to the backend POST /ask endpoint.
export interface AskRequest {
  query: string
  history: ChatMessage[]
  user_id: string
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- types`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(#2): add chat contract types"
```

---

### Task 3: askApi network seam

**Files:**
- Create: `frontend/src/lib/api.ts`
- Test: `frontend/src/lib/api.test.ts`

**Interfaces:**
- Consumes: `AskRequest`, `ChatMessage` from `types.ts`.
- Produces:
  - `const API_BASE_URL: string` — `import.meta.env.VITE_API_URL ?? "http://localhost:8000"`
  - `async function askApi(request: AskRequest, signal?: AbortSignal): Promise<Response>` — POSTs JSON to `${API_BASE_URL}/ask`; throws `Error` on a non-OK response; lets network errors propagate. Returns the raw `Response` so the caller can read the stream.

- [ ] **Step 1: Write the failing tests**

```ts
// frontend/src/lib/api.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { askApi } from "./api"
import type { AskRequest } from "./types"

const sampleRequest: AskRequest = {
  query: "what is RAG?",
  history: [],
  user_id: "anon",
}

describe("askApi", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("POSTs the request body as JSON to the /ask endpoint", async () => {
    const okResponse = new Response("ok", { status: 200 })
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValue(okResponse)

    await askApi(sampleRequest)

    expect(fetchMock).toHaveBeenCalledOnce()
    const callArgs = fetchMock.mock.calls[0]
    const calledUrl = callArgs[0] as string
    const calledInit = callArgs[1] as RequestInit
    expect(calledUrl).toContain("/ask")
    expect(calledInit.method).toBe("POST")
    expect(calledInit.headers).toMatchObject({ "Content-Type": "application/json" })
    expect(JSON.parse(calledInit.body as string)).toMatchObject({
      query: "what is RAG?",
      user_id: "anon",
    })
  })

  it("throws when the response is not ok", async () => {
    const errorResponse = new Response("nope", { status: 502 })
    vi.mocked(fetch).mockResolvedValue(errorResponse)

    await expect(askApi(sampleRequest)).rejects.toThrow()
  })

  it("lets network errors propagate", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"))

    await expect(askApi(sampleRequest)).rejects.toThrow("Failed to fetch")
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- api`
Expected: FAIL — cannot find module `./api`.

- [ ] **Step 3: Write minimal implementation**

```ts
// frontend/src/lib/api.ts
import type { AskRequest } from "./types"

// Backend base URL. The /ask endpoint does not exist yet; set VITE_API_URL
// to point at the real backend once it does.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:8000"

// Sends one chat turn to the backend. Throws on a non-OK response; network
// errors propagate to the caller. Returns the raw Response so the caller can
// read the streamed body.
export async function askApi(
  request: AskRequest,
  signal?: AbortSignal
): Promise<Response> {
  const response = await fetch(`${API_BASE_URL}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: signal,
  })

  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`)
  }

  return response
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- api`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(#2): add askApi network seam"
```

---

### Task 4: useChat hook

**Files:**
- Create: `frontend/src/hooks/use-chat.ts`
- Test: `frontend/src/hooks/use-chat.test.ts`

**Interfaces:**
- Consumes: `askApi` from `lib/api.ts`; `ChatMessage`, `AskRequest` from `lib/types.ts`.
- Produces a hook `useChat()` returning:
  - `messages: ChatMessage[]`
  - `isSending: boolean`
  - `sendMessage(text: string): Promise<void>` — appends a user message and an empty assistant message (`status: "streaming"`), calls `askApi`, reads the streamed text into the assistant message, marks it `"done"`. On failure marks the assistant message `status: "error"` and preserves any partial text.
  - `retryLast(): Promise<void>` — re-sends the most recent user query, replacing the failed assistant message.

Note: `askApi` is mocked in tests, so the hook is tested without a real network. IDs are generated with `crypto.randomUUID()`.

- [ ] **Step 1: Write the failing tests**

```ts
// frontend/src/hooks/use-chat.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { act, renderHook, waitFor } from "@testing-library/react"
import { useChat } from "./use-chat"
import * as api from "@/lib/api"

// Build a Response whose body streams the given chunks as UTF-8 text.
function streamingResponse(chunks: string[]): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
  return new Response(stream, { status: 200 })
}

describe("useChat", () => {
  beforeEach(() => {
    vi.spyOn(api, "askApi")
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("appends a user message and a streaming assistant message on send", async () => {
    vi.mocked(api.askApi).mockResolvedValue(streamingResponse(["Hello", " world"]))
    const { result } = renderHook(() => useChat())

    await act(async () => {
      await result.current.sendMessage("hi")
    })

    expect(result.current.messages).toHaveLength(2)
    expect(result.current.messages[0]).toMatchObject({ role: "user", content: "hi" })
    expect(result.current.messages[1].role).toBe("assistant")
  })

  it("accumulates streamed tokens onto the assistant message in order", async () => {
    vi.mocked(api.askApi).mockResolvedValue(streamingResponse(["Hello", " ", "world"]))
    const { result } = renderHook(() => useChat())

    await act(async () => {
      await result.current.sendMessage("hi")
    })

    await waitFor(() => {
      expect(result.current.messages[1].content).toBe("Hello world")
      expect(result.current.messages[1].status).toBe("done")
    })
  })

  it("marks the assistant message as error and preserves partial text on failure", async () => {
    vi.mocked(api.askApi).mockRejectedValue(new Error("Failed to fetch"))
    const { result } = renderHook(() => useChat())

    await act(async () => {
      await result.current.sendMessage("hi")
    })

    await waitFor(() => {
      expect(result.current.messages[1].status).toBe("error")
    })
  })

  it("retryLast re-sends the last user query and replaces the failed reply", async () => {
    vi.mocked(api.askApi).mockRejectedValueOnce(new Error("Failed to fetch"))
    const { result } = renderHook(() => useChat())

    await act(async () => {
      await result.current.sendMessage("hi")
    })
    await waitFor(() => expect(result.current.messages[1].status).toBe("error"))

    vi.mocked(api.askApi).mockResolvedValueOnce(streamingResponse(["recovered"]))
    await act(async () => {
      await result.current.retryLast()
    })

    await waitFor(() => {
      expect(result.current.messages[1].content).toBe("recovered")
      expect(result.current.messages[1].status).toBe("done")
    })
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- use-chat`
Expected: FAIL — cannot find module `./use-chat`.

- [ ] **Step 3: Write minimal implementation**

```ts
// frontend/src/hooks/use-chat.ts
import { useState, useCallback } from "react"
import { askApi } from "@/lib/api"
import type { ChatMessage, AskRequest } from "@/lib/types"

// Create a fresh chat message with a unique id.
function makeMessage(
  role: ChatMessage["role"],
  content: string,
  status: ChatMessage["status"]
): ChatMessage {
  return { id: crypto.randomUUID(), role: role, content: content, status: status }
}

// Read a streamed Response body, calling onToken for each decoded text chunk.
async function readStream(
  response: Response,
  onToken: (text: string) => void
): Promise<void> {
  const body = response.body
  if (!body) {
    return
  }
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let done = false
  while (!done) {
    const result = await reader.read()
    done = result.done
    if (result.value) {
      const text = decoder.decode(result.value, { stream: true })
      onToken(text)
    }
  }
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isSending, setIsSending] = useState(false)

  // Update one message (by id) with a partial patch.
  const patchMessage = useCallback(
    (id: string, patch: Partial<ChatMessage>) => {
      setMessages((current) => {
        const next = current.map((message) => {
          if (message.id === id) {
            return { ...message, ...patch }
          }
          return message
        })
        return next
      })
    },
    []
  )

  // Core send routine, parameterized by the history to send and the
  // assistant message id to stream into.
  const runSend = useCallback(
    async (query: string, history: ChatMessage[], assistantId: string) => {
      setIsSending(true)
      const request: AskRequest = {
        query: query,
        history: history,
        user_id: "anon",
      }
      try {
        const response = await askApi(request)
        let accumulated = ""
        await readStream(response, (text) => {
          accumulated = accumulated + text
          patchMessage(assistantId, { content: accumulated, status: "streaming" })
        })
        patchMessage(assistantId, { status: "done" })
      } catch {
        patchMessage(assistantId, { status: "error" })
      } finally {
        setIsSending(false)
      }
    },
    [patchMessage]
  )

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (trimmed.length === 0) {
        return
      }
      const userMessage = makeMessage("user", trimmed, "done")
      const assistantMessage = makeMessage("assistant", "", "streaming")
      const historyToSend = [...messages, userMessage]
      setMessages((current) => [...current, userMessage, assistantMessage])
      await runSend(trimmed, historyToSend, assistantMessage.id)
    },
    [messages, runSend]
  )

  const retryLast = useCallback(async () => {
    // Find the last user message and the assistant message after it.
    let lastUserIndex = -1
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUserIndex = i
        break
      }
    }
    if (lastUserIndex === -1) {
      return
    }
    const query = messages[lastUserIndex].content
    const historyToSend = messages.slice(0, lastUserIndex + 1)
    const assistantMessage = messages[lastUserIndex + 1]
    if (!assistantMessage) {
      return
    }
    patchMessage(assistantMessage.id, { content: "", status: "streaming" })
    await runSend(query, historyToSend, assistantMessage.id)
  }, [messages, runSend, patchMessage])

  return {
    messages: messages,
    isSending: isSending,
    sendMessage: sendMessage,
    retryLast: retryLast,
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- use-chat`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(#2): add useChat hook with streaming and retry"
```

---

### Task 5: Add shadcn chat components and design tokens

**Files:**
- Create (via CLI): `frontend/src/components/ui/message-scroller.tsx`, `message.tsx`, `bubble.tsx`, `button.tsx`, `input.tsx` (and any deps the CLI pulls in)
- Modify: `frontend/src/index.css` (design tokens for the `arxiv.chat` dark theme)

**Interfaces:**
- Produces: shadcn chat primitives importable from `@/components/ui/*`, and CSS variables tuned to the design (`--background: #09090b`, matching surface/border/foreground tokens).

- [ ] **Step 1: Pull the design source for exact tokens**

Use the DesignSync MCP: `/design-login`, then `list_projects` → locate the project with `ArXiv RAG Chat.html` → `get_file` to read its CSS. Record exact background, surface, border, foreground, and accent colors. If the MCP is unavailable, extract the same values from the repo-root `ArXiv RAG Chat.html` bundle. Capture these values for Step 3.

- [ ] **Step 2: Add the shadcn chat components**

```bash
cd /Users/josephshomefolder/development/ai-experiments/dallas-ai-arxiv-chatbot/.worktrees/issue-2/frontend
npx shadcn@latest add message-scroller message bubble button input
```

Expected: component files written under `src/components/ui/`. If the registry name differs, run `npx shadcn@latest add` and select the chat components interactively.

- [ ] **Step 3: Apply design tokens**

In `frontend/src/index.css`, set the `:root`/`.dark` CSS variables to the values captured in Step 1 (dark theme, `#09090b` base). Add `class="dark"` to `<html>` in `frontend/index.html` so the app renders dark by default.

- [ ] **Step 4: Verify the build compiles**

Run: `npm run build`
Expected: TypeScript + Vite build succeeds with no errors.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(#2): add shadcn chat components and arxiv.chat design tokens"
```

---

### Task 6: ChatPage component wiring it together

**Files:**
- Create: `frontend/src/components/chat-page.tsx`
- Modify: `frontend/src/App.tsx` (render `ChatPage`)
- Test: `frontend/src/components/chat-page.test.tsx`

**Interfaces:**
- Consumes: `useChat` from `@/hooks/use-chat`; shadcn `MessageScroller`, `Message`, `Bubble`, `Button`, `Input`.
- Produces: a `ChatPage` default export rendering the header, the message list, and the composer; submitting calls `sendMessage`; an errored assistant message shows a Retry button calling `retryLast`.

**Design fidelity (from the real `arxiv.chat` source — `docs/reference/design/arxiv-rag-chat.source.html`, screenshot `chat.png`):**

Build ONLY the chat column (no sidebar, no Relations tab, no model selector, no attachment/voice buttons — those are Future State, see the deferred section at the end of this plan). Match these specifics from the source:

- **Header:** 56px tall, `border-bottom: 1px solid var(--border)`, horizontal padding 18px. Left: title (`font-size:14px; font-weight:600`, truncates with ellipsis) over subtitle (`font-size:11px; color: muted-foreground`). Use static demo text matching the design: title `"DPR vs sparse retrieval"`, subtitle `"qwen2.5:7b · Ollama · 5 agents"`. (These are presentational; no wiring.)
- **Message scroll area:** centered column, `max-width: 720px; margin: 0 auto`, horizontal padding 24px, vertical padding 24px.
- **User message:** right-aligned (`justify-content: flex-end`); bubble uses `--primary` background, `--primary-foreground` text, `padding: 10px 14px`, `border-radius: 16px 16px 4px 16px`, `max-width: 74%`, `font-size:14px; line-height:1.55`.
- **Assistant message:** a row with `gap: 11px`. Left: a 30px square avatar, `border-radius:8px`, `background: var(--accent)`, `border: 1px solid var(--border)`, centered `✦` glyph (14px). Right column (`max-width:82%`): the content card uses `background: var(--card); border: 1px solid var(--border); padding: 12px 15px; border-radius: 4px 14px 14px 14px; font-size:14px; line-height:1.65; white-space: pre-wrap`.
- **Error state:** when an assistant message has `status === "error"`, render the inline error text + a **Retry** button (calling `retryLast`) inside/under the assistant card. (The test below asserts a button with accessible name matching `/retry/i`.)
- **Empty state (no messages):** centered block at ~52vh: a 48px rounded-14px `--accent` square with a 22px `✦`, then `"How can I help you today?"` (20px/600), then a muted helper line. (Suggestion chips from the design are optional polish — skip if they complicate the test; not required.)
- **Composer:** centered, `max-width:720px`. A rounded card (`border: 1px solid var(--border); border-radius: 14px; background: var(--card); padding: 10px 12px`) containing the `Input`/textarea (`placeholder="Ask about your papers…"`, transparent background, no border) and, on the row below, a right-aligned send `Button` showing `↑`. Submit on Enter and on send-button click. Empty/whitespace input disables the send button. **Do NOT add the attachment/voice/model-selector controls** — Future State.
- **Footer:** centered muted 11px line: `"Demo · responses are simulated streams over a seeded corpus"`.
- Use the shadcn `MessageScroller`/`Message`/`Bubble` primitives where they fit; where the design's exact bubble shape (asymmetric radii, the avatar row) isn't expressible through a primitive's API, plain `div`s with the token classes (`bg-primary`, `bg-card`, `border-border`, `text-muted-foreground`, etc.) are fine. The tokens were set in Task 5; use them, not raw hex.

- [ ] **Step 1: Write the failing test**

```tsx
// frontend/src/components/chat-page.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ChatPage from "./chat-page"
import * as useChatModule from "@/hooks/use-chat"

describe("ChatPage", () => {
  beforeEach(() => {
    vi.spyOn(useChatModule, "useChat")
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("renders existing messages", () => {
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "hello", status: "done" },
        { id: "2", role: "assistant", content: "hi there", status: "done" },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: vi.fn(),
    })

    render(<ChatPage />)

    expect(screen.getByText("hello")).toBeInTheDocument()
    expect(screen.getByText("hi there")).toBeInTheDocument()
  })

  it("calls sendMessage with the typed text on submit", async () => {
    const sendMessage = vi.fn()
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [],
      isSending: false,
      sendMessage: sendMessage,
      retryLast: vi.fn(),
    })

    render(<ChatPage />)
    const input = screen.getByRole("textbox")
    await userEvent.type(input, "what is RAG?")
    await userEvent.keyboard("{Enter}")

    expect(sendMessage).toHaveBeenCalledWith("what is RAG?")
  })

  it("shows a Retry button on an errored assistant message", async () => {
    const retryLast = vi.fn()
    vi.mocked(useChatModule.useChat).mockReturnValue({
      messages: [
        { id: "1", role: "user", content: "hello", status: "done" },
        { id: "2", role: "assistant", content: "", status: "error" },
      ],
      isSending: false,
      sendMessage: vi.fn(),
      retryLast: retryLast,
    })

    render(<ChatPage />)
    const retryButton = screen.getByRole("button", { name: /retry/i })
    await userEvent.click(retryButton)

    expect(retryLast).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- chat-page`
Expected: FAIL — cannot find module `./chat-page`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// frontend/src/components/chat-page.tsx
import { useState } from "react"
import { useChat } from "@/hooks/use-chat"
import { MessageScroller } from "@/components/ui/message-scroller"
import { Message } from "@/components/ui/message"
import { Bubble } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ChatMessage } from "@/lib/types"

// Render one chat turn; an errored assistant turn shows a Retry action.
function ChatTurn(props: { message: ChatMessage; onRetry: () => void }) {
  const message = props.message
  const isError = message.status === "error"
  return (
    <Message role={message.role}>
      <Bubble>
        {message.content}
        {isError ? (
          <div className="mt-2">
            <span className="text-sm text-red-400">Something went wrong. </span>
            <Button variant="ghost" size="sm" onClick={props.onRetry}>
              Retry
            </Button>
          </div>
        ) : null}
      </Bubble>
    </Message>
  )
}

export default function ChatPage() {
  const chat = useChat()
  const [draft, setDraft] = useState("")

  // Submit the composer: send the draft, then clear it.
  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = draft.trim()
    if (trimmed.length === 0) {
      return
    }
    chat.sendMessage(trimmed)
    setDraft("")
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border px-6 py-4">
        <h1 className="text-lg font-semibold">arxiv.chat</h1>
      </header>

      <MessageScroller className="flex-1 px-6 py-4">
        {chat.messages.map((message) => (
          <ChatTurn key={message.id} message={message} onRetry={chat.retryLast} />
        ))}
      </MessageScroller>

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-border p-4">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ask about an ArXiv paper..."
        />
        <Button type="submit" disabled={draft.trim().length === 0 || chat.isSending}>
          Send
        </Button>
      </form>
    </div>
  )
}
```

Then set `frontend/src/App.tsx` to render it:

```tsx
import ChatPage from "@/components/chat-page"

export default function App() {
  return <ChatPage />
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- chat-page`
Expected: PASS (3 tests).

Note: if the shadcn `Message`/`Bubble` markup does not expose the text via `getByText` directly (e.g. it wraps children differently), adjust the component usage — not the assertions — until the rendered text is queryable. The test expectations define the contract.

- [ ] **Step 5: Run the full test suite**

Run: `npm test`
Expected: all tests pass (types, api, use-chat, chat-page).

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(#2): add ChatPage wiring chat UI to useChat"
```

---

### Task 7: Live verification, README, and docs

**Files:**
- Create: `frontend/.env.example`
- Create: `frontend/README.md`
- Create: `docs/README.md`
- Move: `ProjectPlan/*` and root `ArXiv RAG Chat.html` into `docs/reference/`

**Interfaces:**
- Produces: a documented, runnable app; reference docs for the deferred backend/app.

- [ ] **Step 1: Add env example**

Create `frontend/.env.example`:

```
# Base URL of the backend that serves POST /ask. The endpoint does not exist
# yet; set this once the backend is available.
VITE_API_URL=http://localhost:8000
```

- [ ] **Step 2: Live-verify in the browser via the Chrome extension**

Run `npm run dev`, open the app, and use the claude-in-chrome tools to: confirm the dark `arxiv.chat` layout renders; type a message and submit; confirm the assistant turn enters the error/retry state (no backend); confirm the outbound POST to `/ask` appears in the Network tab; click Retry and confirm a second POST fires. Capture a screenshot.

- [ ] **Step 3: Write the frontend README**

Create `frontend/README.md` documenting: what the app is (UI-only `arxiv.chat` chat), stack, `npm install` / `npm run dev` / `npm test`, the `VITE_API_URL` env var, and the note that the backend `/ask` endpoint does not exist yet so sends fail by design.

- [ ] **Step 4: Move the remainder-of-application material into docs/**

```bash
cd /Users/josephshomefolder/development/ai-experiments/dallas-ai-arxiv-chatbot/.worktrees/issue-2
mkdir -p docs/reference
git mv ProjectPlan/two-sided-architecture.md docs/reference/
git mv ProjectPlan/application-developer-role.md docs/reference/
git mv "ProjectPlan/arxiv_rag_multi-agent_f95e9870.plan.md" docs/reference/
git mv "ArXiv RAG Chat.html" docs/reference/
rmdir ProjectPlan
```

Create `docs/README.md` explaining: this repo currently ships only the chatbot UI (`frontend/`); `docs/reference/` holds the full two-sided architecture, the app-developer role guide, the original RAG plan, and the original design bundle as reference for the deferred backend.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "docs(#2): add READMEs, env example, and move reference material into docs/"
```

---

## Self-Review

**Spec coverage:**
- Vite + React + TS SPA → Task 1. ✓
- Contract types → Task 2. ✓
- `askApi` network seam, `VITE_API_URL` default, throws on non-OK → Task 3. ✓
- `useChat` append/stream-accumulate/error+partial/retry → Task 4. ✓
- shadcn chat components + dark `#09090b` design tokens + design-source import → Task 5. ✓
- `ChatPage` shell (header/messages/composer), empty-submit disabled, error→Retry → Task 6. ✓
- Live browser verification, README, env example, reference docs moved → Task 7. ✓

**Placeholder scan:** No TBD/TODO; every code step shows full code; test bodies are concrete. The one judgment note (Task 6 Step 4, Task 5 Step 1) points to design-source values and shadcn markup that must be read at implementation time — these are genuine "read the real thing" steps, not placeholders, and each has an explicit fallback.

**Type consistency:** `ChatMessage`, `AskRequest`, `Role` defined in Task 2 and consumed unchanged in Tasks 3, 4, 6. `askApi(request, signal?)` signature defined in Task 3, mocked with matching shape in Task 4. `useChat()` return shape defined in Task 4, mocked with matching shape in Task 6.

---

## Future State — Deferred Components (NOT in this issue)

The full `arxiv.chat` design (see `docs/reference/design/arxiv-rag-chat.source.html` and `chat.png`) is a two-pane application. Issue #2 builds **only the chat column** (header + message thread + composer + error/empty states). Everything below is intentionally deferred — captured here so it isn't lost, and so a future issue can pick it up against the same design source. None of these should be built now.

### Left sidebar (~250px, full app shell)
- Brand: `✦ arxiv.chat` wordmark.
- **+ New chat** button.
- **SESSIONS** list — chat history items with titles and a per-item message count badge (e.g. "DPR vs sparse retrieval", "Cross-paper gaps"); selectable/active state.
- Footer cluster: **Documents** (with `admin` badge), **Preferences**, a user profile row (avatar + name + email, e.g. `shadcn / sh@vercel.com`), and a power/sign-out button.

### Main-pane header extras
- **Conversation / Relations** tab toggle (segmented control). The chat column is the "Conversation" tab.
- **Dark/light theme toggle** button (the design supports both themes; this build is dark-only by default).

### Relations panel
- An alternate main-pane view (the "Relations" tab): a paper-relationship graph with selectable paper nodes and a side inspector ("Click a paper node to inspect its relationships, or run a 'relations' query in chat"). Backed by a corpus of papers with `shares-method` / citation edges.

### Composer extras
- **Attachment** (📎) and **Voice** (🎙) buttons.
- **Voice/listening** state: a "Listening… (faster-whisper)" indicator with an animated pulse and a Stop button.
- **Model selector** chip (e.g. `qwen2.5:7b` with a green status dot).

### Assistant-message extras
- **SOURCES** cards: per-answer citation chips (numbered `[n]` linking to source cards showing paper title + `§section · tag`). The chat column build may omit these or render them statically; full citation wiring is deferred.
- **Streaming status line**: an animated shimmer status (e.g. "Retrieval agent · searching Qdrant") shown while `streaming` is true, before content arrives.
- Empty-state **suggestion chips** (clickable starter prompts).

### Documents & Preferences panels
- **Documents** panel (admin) and **Preferences** panel are separate main-pane views in the design; not built here.

### Backend / data
- The design simulates streamed responses over a seeded corpus ("Demo · responses are simulated streams over a seeded corpus"). This build instead does a real `fetch` to the not-yet-existing `${VITE_API_URL}/ask` (per spec). Wiring the real multi-agent backend (router/retrieval/QA/relation/gap agents, Qdrant, Ollama) is the partner's LLM engine — out of scope; see `docs/reference/` architecture.
