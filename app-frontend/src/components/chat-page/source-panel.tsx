// chat-page/source-panel.tsx
//
// The docked source detail panel (issue #73). Replaces the old center-modal
// SourceDialog: a 372px frosted-glass panel that slides in on the right side
// of the chat body when a citation chip or a source row is clicked. The chat
// column narrows to make room while it is open. Shows the source number, the
// paper title + section, and the retrieved chunk in Geist Mono.
//
// This lives at the page level (rendered by ChatPage) rather than per-message,
// so a single panel is shared across the whole thread — opening a different
// source swaps the content in place.

import { useEffect } from "react";
import type { Source } from "@/lib/types";

export default function SourcePanel({
  source,
  onClose,
}: {
  source: Source;
  onClose: () => void;
}) {
  // Close on Escape so keyboard users can dismiss the panel without reaching
  // for the × button. The listener is attached once while the panel is
  // mounted and torn down on unmount.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      // Fixed 372px column docked to the right of the chat body. `panelIn` (a
      // keyframe defined in index.css) slides + fades it in. align-self:start
      // + max-height:100% keep it pinned to the top and scroll-contained.
      className="animate-panel-in flex shrink-0 self-start"
      style={{
        width: "372px",
        maxHeight: "100%",
        padding: "14px 16px 14px 0",
      }}
    >
      <div
        role="complementary"
        aria-label={`Source ${source.n}: ${source.title}`}
        // The frosted-glass card: translucent card background + backdrop blur,
        // a soft shadow, and a rounded border. Column layout so the header
        // stays put while the chunk body scrolls.
        className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border shadow-2xl"
        style={{
          maxHeight: "100%",
          background: "var(--source-panel-glass-bg)",
          backdropFilter: "var(--source-panel-glass-blur)",
          WebkitBackdropFilter: "var(--source-panel-glass-blur)",
        }}
      >
        {/* Header: source number badge + "SOURCE" label, title, section, × */}
        <div
          className="flex shrink-0 items-start gap-2.5"
          style={{ padding: "15px 14px 13px 16px" }}
        >
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-center gap-1.5">
              {/* Number badge — the same blue chip style as the inline [n]. */}
              <span
                aria-hidden="true"
                className="inline-flex h-4 w-4 items-center justify-center rounded-[5px] text-[10.5px] font-semibold tabular-nums"
                style={{
                  background: "var(--citation-chip-bg)",
                  color: "var(--citation-chip-fg)",
                }}
              >
                {source.n}
              </span>
              <span className="text-[10.5px] font-semibold tracking-[0.06em] text-muted-foreground/70 uppercase">
                Source
              </span>
            </div>
            <div className="text-[13.5px] font-semibold leading-[1.35]">
              {source.title}
            </div>
            <div className="mt-0.5 text-[12px] text-muted-foreground">
              {source.section}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] bg-transparent text-[15px] text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            ×
          </button>
        </div>

        {/* Body: "Retrieved chunk" label + the chunk text in Geist Mono. */}
        <div
          className="min-h-0 flex-1 overflow-y-auto"
          style={{ padding: "0 16px 16px" }}
        >
          <div className="mb-2.5 text-[10.5px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
            Retrieved chunk
          </div>
          <div
            className="text-[12.5px] leading-[1.75] whitespace-pre-wrap text-foreground/85"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {source.text}
          </div>
        </div>
      </div>
    </div>
  );
}
