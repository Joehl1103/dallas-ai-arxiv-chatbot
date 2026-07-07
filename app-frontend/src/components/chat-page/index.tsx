// chat-page/index.tsx
//
// The main chat page: header + scrollable message list + composer + footer.
// Consumes the useChat hook for all state; no sidebar or extra controls (Future State).
// Message rendering lives in messages.tsx and the input box in composer.tsx;
// the small static pieces (header, empty state, footer) stay here.

import { useChat } from "@/hooks/use-chat";
import AppNav from "@/components/app-nav";
import ChatTurn from "./messages";
import Composer from "./composer";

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
