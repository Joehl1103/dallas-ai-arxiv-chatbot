// chat-page/chat-turn/index.tsx

import UserBubble from "./user-bubble";
import AssistantBubble from "./assistant-bubble";
import type { ChatMessage, Source } from "@/lib/types";

/**
 * Renders a single chat turn, dispatching to UserBubble or AssistantBubble.
 * `onOpenSource` is forwarded to the assistant bubble so its citation chips
 * and source rows can open the page-level docked panel.
 */
export default function ChatTurn({
  message,
  onRetry,
  onOpenSource,
}: {
  message: ChatMessage;
  onRetry: () => void;
  onOpenSource: (source: Source) => void;
}) {
  if (message.role === "user") {
    return <UserBubble content={message.content} />;
  }
  return (
    <AssistantBubble
      message={message}
      onRetry={onRetry}
      onOpenSource={onOpenSource}
    />
  );
}
