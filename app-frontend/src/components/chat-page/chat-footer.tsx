// chat-page/chat-footer.tsx

/**
 * Footer: one-line centered muted grounding hint, directly below the
 * composer card (mirrors the mockup's hint line inside the composer's
 * outer wrapper).
 */
export default function ChatFooter() {
  return (
    <p
      className="text-center text-muted-foreground"
      style={{ fontSize: "11px", marginTop: "8px" }}
    >
      Answers are grounded in your ingested arXiv corpus · cite each claim as
      [n]
    </p>
  );
}
