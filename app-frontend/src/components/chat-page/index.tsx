// chat-page/index.tsx
//
// The main chat page: header + scrollable message list + composer + footer.
// Consumes the useChat hook for all state; no sidebar or extra controls (Future State).
// The folder tree mirrors the component tree: sub-components with children of
// their own (chat-turn) are folders whose index.tsx is the parent component.

import { useChat } from "@/hooks/use-chat";
import ChatHeader from "./chat-header";
import EmptyState from "./empty-state";
import ChatTurn from "./chat-turn";
import Composer from "./composer";
import ChatFooter from "./chat-footer";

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
        <Composer
          draft={chat.draft}
          onDraftChange={chat.setDraft}
          onSend={chat.sendMessage}
          onStop={chat.stop}
          isSending={chat.isSending}
        />
        <ChatFooter />
      </div>
    </div>
  );
}
