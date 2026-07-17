// chat-page/chat-turn/assistant-bubble/index.tsx

import AssistantAvatar from "./assistant-avatar";
import TypingIndicator from "./typing-indicator";
import AnswerText from "./answer-text";
import Sources from "./sources";
import { Button } from "@/components/ui/button";
import type { ChatMessage, Source } from "@/lib/types";

/**
 * A single assistant bubble row: avatar left + card right.
 * Shows an inline error message and Retry button when status is "error".
 * `onOpenSource` is forwarded to the citation chips and the Sources section so
 * either can open the page-level docked source panel.
 */
export default function AssistantBubble({
  message,
  onRetry,
  onOpenSource,
}: {
  message: ChatMessage;
  onRetry: () => void;
  onOpenSource: (source: Source) => void;
}) {
  const isError = message.status === "error";
  // Prefer the specific backend error message (e.g. the empty-corpus 409)
  // over a generic fallback, so the user knows what actually went wrong.
  const errorText = message.errorMessage ?? "Something went wrong.";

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
        {/* Answer text (with inline [n] citation chips), or the animated
            typing indicator while pending. */}
        {message.status === "pending" ? (
          <TypingIndicator />
        ) : (
          <AnswerText
            content={message.content}
            sources={message.sources}
            onOpenSource={onOpenSource}
          />
        )}

        {/* Error state: inline message + Retry button */}
        {isError && (
          <div className="mt-2">
            <span className="text-sm text-destructive">{errorText} </span>
            <Button variant="ghost" size="sm" onClick={onRetry}>
              Retry
            </Button>
          </div>
        )}

        {/* Cited sources, if any accompanied this answer: a collapsible
            "Sources · n" section, collapsed by default. */}
        <Sources sources={message.sources} onOpenSource={onOpenSource} />
      </div>
    </div>
  );
}
