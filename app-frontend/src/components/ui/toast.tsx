// ui/toast.tsx
//
// A bottom-center success toast: a green checkmark + message, matching the
// design. Auto-dismisses by calling onDismiss after a fixed delay; the
// parent owns whether the toast is mounted at all (this component doesn't
// track its own visibility beyond firing the dismiss callback once).

import { useEffect } from "react";

// How long the toast stays up before it auto-dismisses, matching the design
// spec's "~2.2s".
const AUTO_DISMISS_MS = 2200;

export default function Toast({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return (
    <div
      role="status"
      className="fixed bottom-[22px] left-1/2 z-60 flex -translate-x-1/2 items-center gap-2.5 rounded-[10px] border border-border bg-popover px-3.5 py-2.5 shadow-2xl"
    >
      <span
        aria-hidden="true"
        className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-green-500 text-[11px] text-background"
      >
        ✓
      </span>
      <span className="text-[13px] font-medium">{message}</span>
    </div>
  );
}
