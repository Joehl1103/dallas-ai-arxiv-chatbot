// chat-page/chat-turn/assistant-bubble/assistant-avatar.tsx

/**
 * The ✦ avatar shown to the left of each assistant message.
 * 30px square, accent background, rounded-8px, centered glyph.
 */
export default function AssistantAvatar() {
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
