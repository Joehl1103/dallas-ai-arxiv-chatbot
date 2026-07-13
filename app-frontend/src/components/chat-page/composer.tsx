// chat-page/composer.tsx

import { Button } from "@/components/ui/button";

/**
 * Composer: textarea + send/stop button, inside a rounded card.
 * Submits on Enter (without Shift) or send button click.
 * Send is disabled when the draft is empty/whitespace or a send is in flight.
 *
 * The draft text is a controlled prop (not local state) so that stop() in
 * useChat can restore the original query after undoing a send (#50).
 */
export default function Composer({
  draft,
  onDraftChange,
  onSend,
  onStop,
  isSending,
}: {
  draft: string;
  onDraftChange: (text: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  isSending: boolean;
}) {
  // Submit the draft if it has non-whitespace content.
  function submit() {
    if (isSending) {
      return;
    }
    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      return;
    }
    onSend(trimmed);
    onDraftChange("");
  }

  // Submit on Enter; allow Shift+Enter for newlines.
  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  const canSend = draft.trim().length > 0 && !isSending;

  return (
    <div
      className="border border-border bg-card"
      style={{ borderRadius: "14px", padding: "10px 12px" }}
    >
      {/* Textarea row: transparent background, no visible border */}
      <textarea
        role="textbox"
        aria-multiline="true"
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Ask about your papers…"
        rows={1}
        className="w-full resize-none bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        style={{ border: "none" }}
      />

      {/* Action row: send/stop button, right-aligned. While a send is in
          flight the arrow becomes a stop control (#50) instead of being
          disabled — the user can cancel instead of just waiting. */}
      <div className="flex justify-end pt-1">
        {isSending ? (
          <Button
            variant="default"
            size="icon"
            onClick={onStop}
            aria-label="Stop"
          >
            ■
          </Button>
        ) : (
          <Button
            variant="default"
            size="icon"
            onClick={submit}
            disabled={!canSend}
            aria-label="Send message"
          >
            ↑
          </Button>
        )}
      </div>
    </div>
  );
}
