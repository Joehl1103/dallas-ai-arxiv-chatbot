// frontend/src/hooks/use-chat.ts
import { useCallback, useRef, useState } from "react";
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

// Bookkeeping for the exchange currently in flight, so stop() knows what to
// undo. Cleared once the send settles (success, error, or stop).
interface InFlightExchange {
  query: string;
  userMessageId: string;
  assistantMessageId: string;
  // A fresh send() creates both messages, so stopping it should remove them
  // (a true undo). A retry re-sends a pre-existing question and reuses its
  // existing reply bubble, so stopping a retry must not delete that
  // history — it should only put the reply back into an error state.
  removeOptimisticMessages: boolean;
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSending, setIsSending] = useState(false);
  // The composer's draft text lives here (not in Composer's own state) so
  // stop() can restore the original query into it after undoing a send.
  const [draft, setDraft] = useState("");

  // The AbortController for the current send, held in a ref so stop() (a
  // separate callback) can reach the same controller runSend created. A
  // fresh controller is made per send — controllers are single-use.
  const abortControllerRef = useRef<AbortController | null>(null);
  // What to undo if stop() is called — null when no send is in flight.
  const inFlightRef = useRef<InFlightExchange | null>(null);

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

  // Remove one message (by id) — used by stop() to undo the optimistic
  // bubbles a send created.
  const removeMessage = useCallback((id: string) => {
    setMessages((current) => current.filter((message) => message.id !== id));
  }, []);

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
      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      try {
        const response = await askApi(request, abortController.signal);
        patchMessage(assistantId, {
          content: response.answer,
          sources: response.sources,
          status: "done",
        });
      } catch (error) {
        // A user-initiated stop() already tore down both bubbles and
        // restored the draft — surfacing this as an "error" status would
        // fight with that undo, so it's swallowed here instead.
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        patchMessage(assistantId, { status: "error" });
      } finally {
        setIsSending(false);
        abortControllerRef.current = null;
        inFlightRef.current = null;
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
      inFlightRef.current = {
        query: trimmed,
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage.id,
        removeOptimisticMessages: true,
      };
      setMessages((current) => [...current, userMessage, assistantMessage]);
      await runSend(trimmed, historyToSend, assistantMessage.id);
    },
    [messages, runSend],
  );

  // stop() = "undo the send" (#50): abort the in-flight fetch and restore
  // the typed query into the draft so the user can edit and resend. For a
  // fresh send this removes both bubbles it created (a true undo); for a
  // retry the question and reply already existed before the retry, so they
  // stay — the reply is just put back into an error state. A no-op if
  // nothing is in flight.
  const stop = useCallback(() => {
    const inFlight = inFlightRef.current;
    if (inFlight === null) {
      return;
    }
    abortControllerRef.current?.abort();
    if (inFlight.removeOptimisticMessages) {
      removeMessage(inFlight.userMessageId);
      removeMessage(inFlight.assistantMessageId);
    } else {
      patchMessage(inFlight.assistantMessageId, { status: "error" });
    }
    setDraft(inFlight.query);
    // runSend's `finally` block also clears isSending/inFlightRef once the
    // aborted askApi promise settles, but we clear them here too so the UI
    // updates on the same tick as the click rather than waiting a
    // microtask for the fetch rejection to propagate.
    setIsSending(false);
    inFlightRef.current = null;
  }, [patchMessage, removeMessage]);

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
    });
    inFlightRef.current = {
      query: query,
      userMessageId: messages[lastUserIndex].id,
      assistantMessageId: assistantMessage.id,
      removeOptimisticMessages: false,
    };
    await runSend(query, historyToSend, assistantMessage.id);
  }, [messages, runSend, patchMessage]);

  return {
    messages: messages,
    isSending: isSending,
    draft: draft,
    setDraft: setDraft,
    sendMessage: sendMessage,
    retryLast: retryLast,
    stop: stop,
  };
}
