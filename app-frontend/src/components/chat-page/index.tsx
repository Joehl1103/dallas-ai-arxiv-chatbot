// chat-page/index.tsx
//
// The main chat page: header + scrollable message list + composer + footer.
// Consumes the useChat hook for all state; no sidebar or extra controls (Future State).
// The folder tree mirrors the component tree: sub-components with children of
// their own (chat-turn) are folders whose index.tsx is the parent component.

import { useCallback, useState } from "react";
import { useChat } from "@/hooks/use-chat";
import ChatHeader from "./chat-header";
import EmptyState from "./empty-state";
import ChatTurn from "./chat-turn";
import Composer from "./composer";
import ChatFooter from "./chat-footer";
import ReferenceSidebar from "./reference-sidebar";
import SourcePanel from "./source-panel";
import type { Source } from "@/lib/types";

/**
 * ChatPage: the full chat column.
 * Renders header / message area / composer / footer, plus the docked source
 * detail panel (issue #73). Chat state comes entirely from useChat().
 *
 * The "which source is open" state lives here rather than per-message so a
 * single panel is shared across the whole thread: clicking a citation chip or
 * a source row in any assistant message opens that source in the one docked
 * panel, and the chat column narrows to make room while it is open.
 */
export default function ChatPage() {
  const chat = useChat();
  const hasMessages = chat.messages.length > 0;

  // The source currently shown in the docked panel, or null when it is closed.
  const [activeSource, setActiveSource] = useState<Source | null>(null);

  // Open the panel on the given source (called by chips and source rows).
  function openSource(source: Source) {
    setActiveSource(source);
  }

  // Close the panel. Wrapped in useCallback so its reference stays stable
  // across ChatPage re-renders — SourcePanel's Escape-key listener depends
  // on this function, and an unstable reference would tear down and
  // re-attach that listener on every render.
  const closeSource = useCallback(() => {
    setActiveSource(null);
  }, []);

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <ChatHeader />

      {/* Body: reference sidebar (relatively positioned so its floating
          toggle button anchors correctly) + the main chat column. */}
      <div className="relative flex flex-1 min-h-0">
        <ReferenceSidebar />

        <div className="flex flex-1 min-w-0 flex-col">
          {/* Message thread: centered column, max-width 640px */}
          <div className="flex flex-1 flex-col overflow-y-auto">
            <div
              className="mx-auto w-full flex flex-col flex-1"
              style={{ maxWidth: "640px", padding: "20px" }}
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
                      onOpenSource={openSource}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Composer + footer: centered, max-width 640px */}
          <div
            className="mx-auto w-full shrink-0"
            style={{ maxWidth: "640px", padding: "0 20px 8px" }}
          >
            <Composer onSend={chat.sendMessage} isSending={chat.isSending} />
            <ChatFooter />
          </div>
        </div>

        {/* Docked source detail panel: a sibling of the chat column, so the
            column narrows when it mounts. Only rendered when a source is
            open. */}
        {activeSource && (
          <SourcePanel source={activeSource} onClose={closeSource} />
        )}
      </div>
    </div>
  );
}
