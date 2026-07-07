// chat-page/chat-turn/user-bubble.tsx

/**
 * A single user bubble: right-aligned, primary background, asymmetric radius.
 * Uses plain divs because the shadcn Bubble primitive doesn't expose per-corner radius.
 */
export default function UserBubble({ content }: { content: string }) {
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
