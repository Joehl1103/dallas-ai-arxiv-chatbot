// chat-page/chat-turn/assistant-bubble/index.tsx

import AssistantAvatar from "./assistant-avatar";
import TypingIndicator from "./typing-indicator";
import Sources from "./sources";
import { Button } from "@/components/ui/button";
import type { ChatMessage } from "@/lib/types";

/**
 * A single assistant bubble row: avatar left + card right.
 * Shows an inline error message and Retry button when status is "error".
 */
export default function AssistantBubble({
  message,
  onRetry,
}: {
  message: ChatMessage;
  onRetry: () => void;
}) {
  const isError = message.status === "error";

  return (
    <div className="flex items-start" style={{ gap: "11px" }}>
      <AssistantAvatar />

      {/* Content card: card background, asymmetric radius, pre-wrap text */}
      <div
        className="bg-card border border-border text-card-foreground"
        style={{
          maxWidth: "82%",
          padding: "12px 15px",
          borderRadius: "4px 14px 14px 14px",
          fontSize: "14px",
          lineHeight: "1.65",
          whiteSpace: "pre-wrap",
        }}
      >
        {/* Answer text, or the animated typing indicator while pending */}
        {message.status === "pending" ? <TypingIndicator /> : message.content}

        {/* Error state: the backend's message (e.g. "Cannot reach the Ollama
            service. …") + Retry button, falling back to a generic line. */}
        {isError && (
          <div className="mt-2">
            <span className="text-sm text-destructive">
              {message.error ?? "Something went wrong."}{" "}
            </span>
            <Button variant="ghost" size="sm" onClick={onRetry}>
              Retry
            </Button>
          </div>
        )}

        {/* Cited sources, if any accompanied this answer */}
        <Sources sources={message.sources} />
      </div>
    </div>
  );
}
