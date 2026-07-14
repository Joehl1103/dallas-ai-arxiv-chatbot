// sources/source-dialog.tsx
//
// The Source dialog: shown when a source chip is clicked. Displays the
// paper's title, a "section" meta line, an optional cosine-score badge, and
// the retrieved chunk text in a mono block. Matches the design's dialog —
// a centered card over a dimmed backdrop, closable via backdrop click or
// the × button.

import { useEffect } from "react";
import type { Source } from "@/lib/types";

export default function SourceDialog({
  source,
  onClose,
}: {
  source: Source;
  onClose: () => void;
}) {
  // Close on Escape so keyboard users can dismiss the modal without reaching
  // for the mouse — the backdrop click and × button already cover pointer
  // users. Listener is attached once while the dialog is mounted.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // The cosine-score badge only renders when the backend actually forwarded
  // a score — the current /api/chat contract strips it (see lib/types.ts),
  // so this degrades gracefully to "no badge" rather than showing a fake
  // number.
  // Capture the score in a typed local once, after the runtime check, so the
  // JSX below reads a plain `number` instead of relying on a non-null
  // assertion that could drift out of sync with the check.
  const score = typeof source.score === "number" ? source.score : undefined;
  const hasScore = score !== undefined;

  return (
    <div
      // Clicking the dimmed backdrop closes the dialog, matching the design.
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={source.title}
        // Stop propagation so clicks inside the card don't bubble to the
        // backdrop's onClose handler.
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl"
      >
        {/* Header: icon + title/meta + close button */}
        <div className="flex items-start gap-3 border-b border-border p-4">
          <div
            aria-hidden="true"
            className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg bg-accent"
          >
            📄
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{source.title}</p>
            <p className="text-xs text-muted-foreground">{source.section}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground"
          >
            ×
          </button>
        </div>

        {/* Body: "Retrieved chunk" label + optional score badge + mono text */}
        <div className="p-4.5">
          <div className="mb-2.5 flex items-center gap-2">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Retrieved chunk
            </span>
            {hasScore && (
              <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] text-foreground">
                cosine {score.toFixed(2)}
              </span>
            )}
          </div>
          <div
            className="rounded-[10px] border border-border bg-background p-3.5 text-[13.5px] leading-[1.7] text-card-foreground"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {source.text}
          </div>
        </div>
      </div>
    </div>
  );
}
