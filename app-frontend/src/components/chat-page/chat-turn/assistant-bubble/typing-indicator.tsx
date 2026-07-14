// chat-page/chat-turn/assistant-bubble/typing-indicator.tsx

import { useEffect, useState } from "react";

// The two status labels shown while an assistant reply is pending, matching
// the design's spec. The real app is UNARY — one buffered POST /api/chat
// call, no token streaming (that's tracked separately in issue #22) — so
// this is a timed cycle between two static labels for the single pending
// request, not a live progress feed from the backend.
const RETRIEVAL_LABEL = "Retrieval agent · searching Qdrant";
const SYNTHESIS_LABEL = "QA agent · synthesizing";

// How long the retrieval-phase label shows before switching to the
// synthesis-phase label. Picked to roughly match how long retrieval usually
// takes relative to generation; it's a cosmetic pacing choice, not measured
// from the backend, since the backend doesn't report phase progress.
const RETRIEVAL_PHASE_MS = 900;

/**
 * Animated status line shown while an assistant reply is pending: a
 * spinner plus a shimmering label that cycles from "searching Qdrant" to
 * "synthesizing". Exposed as a status region so screen readers announce
 * the wait.
 */
export default function TypingIndicator() {
  const [label, setLabel] = useState(RETRIEVAL_LABEL);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLabel(SYNTHESIS_LABEL);
    }, RETRIEVAL_PHASE_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <span
      role="status"
      // No static aria-label: the visible label text (which cycles from the
      // retrieval phase to the synthesis phase) serves as the accessible name,
      // so role="status" announces each phase transition to screen readers.
      className="flex items-center gap-2"
    >
      {/* Spinner: a single rotating ring, matches the design's border spinner */}
      <span
        aria-hidden="true"
        className="h-[13px] w-[13px] shrink-0 animate-spin rounded-full border-2 border-border border-t-muted-foreground"
      />
      {/* Shimmering label text — the shimmer keyframes live in index.css */}
      <span className="status-shimmer text-[12.5px]">{label}</span>
    </span>
  );
}
