// chat-page/empty-state.tsx

/**
 * Empty state shown when there are no messages.
 * Centered vertically at ~52 vh.
 */
export default function EmptyState() {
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
