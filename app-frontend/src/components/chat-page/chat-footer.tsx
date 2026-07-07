// chat-page/chat-footer.tsx

/**
 * Footer: one-line centered muted disclaimer.
 */
export default function ChatFooter() {
  return (
    <p
      className="py-2 text-center text-muted-foreground"
      style={{ fontSize: "11px" }}
    >
      Demo · responses are generated over a seeded corpus
    </p>
  );
}
