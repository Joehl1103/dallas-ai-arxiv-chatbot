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
  // assistant message id to write the answer into. The backend returns one
  // buffered JSON object, so we await the whole response and patch the answer
  // text + sources in a single update.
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
        patchMessage(assistantId, {
          content: response.answer,
          sources: response.sources,
          status: "done",
        });
      } catch (error) {
        // Surface the backend's message (e.g. "Cannot reach the Ollama
        // service. …") so the user sees what to fix, not a generic error.
        const message =
          error instanceof Error && error.message.trim() !== ""
            ? error.message
            : "Something went wrong.";
        patchMessage(assistantId, { status: "error", error: message });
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
      const assistantMessage = makeMessage("assistant", "", "pending");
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
    // Reset the failed reply back to a pending state before re-sending.
    patchMessage(assistantMessage.id, {
      content: "",
      status: "pending",
      sources: undefined,
      error: undefined,
    });
    await runSend(query, historyToSend, assistantMessage.id);
  }, [messages, runSend, patchMessage]);

  return {
    messages: messages,
    isSending: isSending,
    sendMessage: sendMessage,
    retryLast: retryLast,
  };
}
