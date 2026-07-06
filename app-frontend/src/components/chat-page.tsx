// frontend/src/components/chat-page.tsx
//
// The main chat page: header + scrollable message list + composer + footer.
// Consumes the useChat hook for all state; no sidebar or extra controls (Future State).

import { useState } from "react";
import { useChat } from "@/hooks/use-chat";
import AppNav from "@/components/app-nav";
import { Button } from "@/components/ui/button";
import type { ChatMessage, Source } from "@/lib/types";

// ─── Sub-components ───────────────────────────────────────────────────────────

/**
 * Static header: title + subtitle, 56 px tall with a bottom border, plus the
 * app navigation on the right. Text is presentational demo text — no wiring
 * needed.
 */
function ChatHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-[18px]">
      <div className="min-w-0">
        {/* Title: 14px/600, truncates */}
        <p
          className="truncate text-sm font-semibold leading-tight"
          style={{ fontSize: "14px" }}
        >
          DPR vs sparse retrieval
        </p>
        {/* Subtitle: 11px, muted */}
        <p
          className="text-muted-foreground leading-tight"
          style={{ fontSize: "11px" }}
        >
          qwen2.5:7b · Ollama · 5 agents
        </p>
      </div>
      <AppNav />
    </header>
  );
}

/**
 * Empty state shown when there are no messages.
 * Centered vertically at ~52 vh.
 */
function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center">
      {/* 48px accent square with ✦ glyph */}
      <div
        className="mb-4 flex items-center justify-center rounded-[14px] bg-accent border border-border"
        style={{ width: "48px", height: "48px" }}
      >
        <span style={{ fontSize: "22px" }} aria-hidden="true">
          ✦
        </span>
      </div>
      <p className="mb-1 text-xl font-semibold">How can I help you today?</p>
      <p className="text-muted-foreground text-sm">
        Ask a question about your ArXiv papers.
      </p>
    </div>
  );
}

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
function ChatTurn({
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

/**
 * Composer: textarea + send button, inside a rounded card.
 * Submits on Enter (without Shift) or send button click.
 * Send is disabled when the draft is empty/whitespace or a send is in flight.
 */
function Composer({
  onSend,
  isSending,
}: {
  onSend: (text: string) => void;
  isSending: boolean;
}) {
  const [draft, setDraft] = useState("");

  // Submit the draft if it has non-whitespace content.
  function submit() {
    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      return;
    }
    onSend(trimmed);
    setDraft("");
  }

  // Submit on Enter; allow Shift+Enter for newlines.
  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  const canSend = draft.trim().length > 0 && !isSending;

  return (
    <div
      className="border border-border bg-card"
      style={{ borderRadius: "14px", padding: "10px 12px" }}
    >
      {/* Textarea row: transparent background, no visible border */}
      <textarea
        role="textbox"
        aria-multiline="true"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Ask about your papers…"
        rows={1}
        className="w-full resize-none bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        style={{ border: "none" }}
      />

      {/* Action row: send button, right-aligned */}
      <div className="flex justify-end pt-1">
        <Button
          variant="default"
          size="icon"
          onClick={submit}
          disabled={!canSend}
          aria-label="Send message"
        >
          ↑
        </Button>
      </div>
    </div>
  );
}

/**
 * Footer: one-line centered muted disclaimer.
 */
function ChatFooter() {
  return (
    <p
      className="py-2 text-center text-muted-foreground"
      style={{ fontSize: "11px" }}
    >
      Demo · responses are generated over a seeded corpus
    </p>
  );
}

// ─── Page root ────────────────────────────────────────────────────────────────

/**
 * ChatPage: the full chat column.
 * Renders header / message area / composer / footer.
 * Chat state comes entirely from useChat().
 */
export default function ChatPage() {
  const chat = useChat();
  const hasMessages = chat.messages.length > 0;

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <ChatHeader />

      {/* Message thread: centered column, max-width 720px */}
      <div className="flex flex-1 flex-col overflow-y-auto">
        <div
          className="mx-auto w-full flex flex-col flex-1"
          style={{ maxWidth: "720px", padding: "24px" }}
        >
          {/* Empty state when no messages */}
          {!hasMessages && <EmptyState />}

          {/* Message list */}
          {hasMessages && (
            <div className="flex flex-col gap-4">
              {chat.messages.map((message) => (
                <ChatTurn
                  key={message.id}
                  message={message}
                  onRetry={chat.retryLast}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Composer + footer: centered, max-width 720px */}
      <div
        className="mx-auto w-full shrink-0"
        style={{ maxWidth: "720px", padding: "0 24px 8px" }}
      >
        <Composer onSend={chat.sendMessage} isSending={chat.isSending} />
        <ChatFooter />
      </div>
    </div>
  );
}
