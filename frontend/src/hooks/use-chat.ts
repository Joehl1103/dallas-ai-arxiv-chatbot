// frontend/src/hooks/use-chat.ts
import { useState, useCallback } from "react";
import { askApi } from "@/lib/api";
import type { ChatMessage, AskRequest } from "@/lib/types";

// Create a fresh chat message with a unique id.
function makeMessage(
  role: ChatMessage["role"],
  content: string,
  status: ChatMessage["status"],
): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role: role,
    content: content,
    status: status,
  };
}

// Read a streamed Response body, calling onToken for each decoded text chunk.
async function readStream(
  response: Response,
  onToken: (text: string) => void,
): Promise<void> {
  const body = response.body;
  if (!body) {
    return;
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let done = false;
  while (!done) {
    const result = await reader.read();
    done = result.done;
    if (result.value) {
      const text = decoder.decode(result.value, { stream: true });
      onToken(text);
    }
  }
  // Flush any bytes the decoder buffered across chunk boundaries.
  // A multi-byte UTF-8 character split over two chunks would be lost
  // without this final decode() call (called with no arguments = flush mode).
  const trailing = decoder.decode();
  if (trailing) {
    onToken(trailing);
  }
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSending, setIsSending] = useState(false);

  // Update one message (by id) with a partial patch.
  const patchMessage = useCallback(
    (id: string, patch: Partial<ChatMessage>) => {
      setMessages((current) => {
        const next = current.map((message) => {
          if (message.id === id) {
            return { ...message, ...patch };
          }
          return message;
        });
        return next;
      });
    },
    [],
  );

  // Core send routine, parameterized by the history to send and the
  // assistant message id to stream into.
  const runSend = useCallback(
    async (query: string, history: ChatMessage[], assistantId: string) => {
      setIsSending(true);
      const request: AskRequest = {
        query: query,
        history: history,
        user_id: "anon",
      };
      try {
        const response = await askApi(request);
        let accumulated = "";
        await readStream(response, (text) => {
          accumulated = accumulated + text;
          patchMessage(assistantId, {
            content: accumulated,
            status: "streaming",
          });
        });
        patchMessage(assistantId, { status: "done" });
      } catch {
        patchMessage(assistantId, { status: "error" });
      } finally {
        setIsSending(false);
      }
    },
    [patchMessage],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (trimmed.length === 0) {
        return;
      }
      const userMessage = makeMessage("user", trimmed, "done");
      const assistantMessage = makeMessage("assistant", "", "streaming");
      const historyToSend = [...messages, userMessage];
      setMessages((current) => [...current, userMessage, assistantMessage]);
      await runSend(trimmed, historyToSend, assistantMessage.id);
    },
    [messages, runSend],
  );

  const retryLast = useCallback(async () => {
    // Find the last user message and the assistant message after it.
    let lastUserIndex = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex === -1) {
      return;
    }
    const query = messages[lastUserIndex].content;
    const historyToSend = messages.slice(0, lastUserIndex + 1);
    const assistantMessage = messages[lastUserIndex + 1];
    if (!assistantMessage) {
      return;
    }
    patchMessage(assistantMessage.id, { content: "", status: "streaming" });
    await runSend(query, historyToSend, assistantMessage.id);
  }, [messages, runSend, patchMessage]);

  return {
    messages: messages,
    isSending: isSending,
    sendMessage: sendMessage,
    retryLast: retryLast,
  };
}
