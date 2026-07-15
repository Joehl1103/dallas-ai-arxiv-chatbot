// frontend/src/hooks/use-chat.ts
import { useState, useCallback } from "react";
import { askApiStream } from "@/lib/api";
import type { ChatMessage, AskRequest, Source } from "@/lib/types";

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

  // Core send: stream SSE from /api/chat/stream into the assistant bubble.
  // Issue #22 Slice 5 — tokens append live; sources arrive on done/meta.
  const runSend = useCallback(
    async (query: string, history: ChatMessage[], assistantId: string) => {
      setIsSending(true);
      const request: AskRequest = {
        query: query,
        history: history,
        user_id: "anon",
      };
      let accumulated = "";
      let latestSources: Source[] | undefined;
      let sawErrorEvent = false;

      try {
        await askApiStream(request, {
          onStatus(phase) {
            patchMessage(assistantId, { streamPhase: phase });
          },
          onToken(text) {
            accumulated += text;
            patchMessage(assistantId, {
              content: accumulated,
              status: "streaming",
            });
          },
          onDone(payload) {
            accumulated = payload.answer || accumulated;
            latestSources = payload.sources;
            patchMessage(assistantId, {
              content: accumulated,
              sources: latestSources,
            });
          },
          onMeta(payload) {
            latestSources = payload.sources;
            patchMessage(assistantId, {
              sources: latestSources,
            });
          },
          onErrorEvent() {
            sawErrorEvent = true;
            patchMessage(assistantId, { status: "error" });
          },
        });

        if (!sawErrorEvent) {
          patchMessage(assistantId, {
            content: accumulated,
            sources: latestSources,
            status: "done",
            streamPhase: undefined,
          });
        }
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
      const assistantMessage = makeMessage("assistant", "", "pending");
      const historyToSend = [...messages, userMessage];
      setMessages((current) => [...current, userMessage, assistantMessage]);
      await runSend(trimmed, historyToSend, assistantMessage.id);
    },
    [messages, runSend],
  );

  const retryLast = useCallback(async () => {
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
    patchMessage(assistantMessage.id, {
      content: "",
      status: "pending",
      sources: undefined,
      streamPhase: undefined,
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
