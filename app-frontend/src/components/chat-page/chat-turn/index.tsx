// chat-page/chat-turn/index.tsx

import UserBubble from "./user-bubble";
import AssistantBubble from "./assistant-bubble";
import type { ChatMessage } from "@/lib/types";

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
