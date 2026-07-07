// chat-page/messages.tsx
//
// Everything that renders a chat turn: the user bubble, the assistant bubble
// (avatar, typing indicator, error state, cited sources), and the ChatTurn
// dispatcher that picks between them. Only ChatTurn is exported — the rest
// are internal helpers.

import { Button } from "@/components/ui/button";
import type { ChatMessage, Source } from "@/lib/types";

/**
 * A single user bubble: right-aligned, primary background, asymmetric radius.
 * Uses plain divs because the shadcn Bubble primitive doesn't expose per-corner radius.
 */
function UserBubble({ content }: { content: string }) {
  return (
    <div className="flex justify-end">
      <div
        className="bg-primary text-primary-foreground"
        style={{
          padding: "10px 14px",
          borderRadius: "16px 16px 4px 16px",
          maxWidth: "74%",
          fontSize: "14px",
          lineHeight: "1.55",
        }}
      >
        {content}
      </div>
    </div>
  );
}

/**
 * The ✦ avatar shown to the left of each assistant message.
 * 30px square, accent background, rounded-8px, centered glyph.
 */
function AssistantAvatar() {
  return (
    <div
      className="flex shrink-0 items-center justify-center bg-accent border border-border rounded-lg"
      style={{ width: "30px", height: "30px" }}
      aria-hidden="true"
    >
      <span style={{ fontSize: "14px" }}>✦</span>
    </div>
  );
}

/**
 * Animated three-dot typing indicator shown while an assistant reply is
 * pending. Pure CSS: each dot shares one keyframe animation, staggered via
 * animation-delay (see .typing-dot in index.css). Exposed as a status region
 * so screen readers announce the wait.
 */
function TypingIndicator() {
  return (
    <span role="status" aria-label="Assistant is typing">
      <span className="typing-dot" />
      <span className="typing-dot" />
      <span className="typing-dot" />
    </span>
  );
}

/**
 * A single cited source: [n] title · section, with the snippet beneath.
 * Presentational only — the citation number matches the [n] markers in the
 * answer text.
 */
function SourceItem({ source }: { source: Source }) {
  return (
    <li className="border-t border-border pt-2">
      {/* Citation line: [n] title · section */}
      <p className="text-xs font-medium text-foreground">
        [{source.n}] {source.title}
        <span className="text-muted-foreground"> · {source.section}</span>
      </p>
      {/* The snippet text backing the citation */}
      <p className="mt-1 text-xs text-muted-foreground">{source.text}</p>
    </li>
  );
}

/**
 * The sources block shown beneath an assistant answer. Renders nothing when
 * there are no sources, so it is safe to always include in the bubble.
 */
function Sources({ sources }: { sources?: Source[] }) {
  if (!sources || sources.length === 0) {
    return null;
  }

  return (
    <div className="mt-3">
      <p className="mb-1 text-xs font-semibold text-muted-foreground">
        Sources
      </p>
      <ul className="flex flex-col gap-2">
        {sources.map((source) => (
          <SourceItem key={source.n} source={source} />
        ))}
      </ul>
    </div>
  );
}

/**
 * A single assistant bubble row: avatar left + card right.
 * Shows an inline error message and Retry button when status is "error".
 */
function AssistantBubble({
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

        {/* Error state: inline message + Retry button */}
        {isError && (
          <div className="mt-2">
            <span className="text-sm text-destructive">
              Something went wrong.{" "}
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

/**
 * Renders a single chat turn, dispatching to UserBubble or AssistantBubble.
 */
export default function ChatTurn({
  message,
  onRetry,
}: {
  message: ChatMessage;
  onRetry: () => void;
}) {
  if (message.role === "user") {
    return <UserBubble content={message.content} />;
  }
  return <AssistantBubble message={message} onRetry={onRetry} />;
}
