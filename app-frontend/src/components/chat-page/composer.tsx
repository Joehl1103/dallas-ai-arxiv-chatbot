// chat-page/composer.tsx

import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * Composer: textarea + send button, inside a rounded card.
 * Submits on Enter (without Shift) or send button click.
 * Send is disabled when the draft is empty/whitespace or a send is in flight.
 */
export default function Composer({
  onSend,
  isSending,
}: {
  onSend: (text: string) => void;
  isSending: boolean;
}) {
  const [draft, setDraft] = useState("");

  // Submit the draft if it has non-whitespace content.
  function submit() {
    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      return;
    }
    onSend(trimmed);
    setDraft("");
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
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Ask about your papers…"
        rows={1}
        className="w-full resize-none bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        style={{ border: "none" }}
      />

      {/* Action row: model-status pill on the left, send button pushed right */}
      <div className="flex items-center pt-1" style={{ gap: "8px" }}>
        {/* Model-status pill: green dot + model name, bordered box */}
        <div
          className="flex items-center border border-border text-muted-foreground"
          style={{
            height: "32px",
            padding: "0 10px",
            borderRadius: "8px",
            fontSize: "12px",
            gap: "6px",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              background: "#22c55e",
            }}
          />
          qwen2.5:7b
        </div>

        <Button
          variant="default"
          size="icon"
          onClick={submit}
          disabled={!canSend}
          aria-label="Send message"
          style={{ marginLeft: "auto" }}
        >
          ↑
        </Button>
      </div>
    </div>
  );
}
