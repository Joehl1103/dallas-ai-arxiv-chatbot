// chat-page/chat-turn/assistant-bubble/typing-indicator.tsx

/**
 * Animated three-dot typing indicator shown while an assistant reply is
 * pending. Pure CSS: each dot shares one keyframe animation, staggered via
 * animation-delay (see .typing-dot in index.css). Exposed as a status region
 * so screen readers announce the wait.
 */
export default function TypingIndicator() {
  return (
    <span role="status" aria-label="Assistant is typing">
      <span className="typing-dot" />
      <span className="typing-dot" />
      <span className="typing-dot" />
    </span>
  );
}
