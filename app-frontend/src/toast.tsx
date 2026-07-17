// toast.tsx — app-wide toast context (issue #97).
//
// Mirrors theme.tsx's ThemeProvider: a single React context owns the one
// toast that can be on screen, so any route can raise a notification without
// each page mounting its own <Toast>. Two callers use it today — AppNav (the
// "chat is locked" notice) and SourcesPage (the "chat unlocked" confirmation)
// — but there is only ever one mounted toast and one place that dismisses it.
//
// The presentational ui/toast.tsx is reused unchanged as this provider's
// render output; the provider adds only the "which message, if any" state.

import { createContext, useContext, useState, type ReactNode } from "react";
import Toast from "@/components/ui/toast";

interface ToastContextValue {
  // Show a toast with the given message, replacing any current one.
  show: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  // The message currently being shown, or null when no toast is up. The
  // Toast component is mounted only while this is non-null, so mounting it
  // is what makes it appear and unmounting it (on dismiss) makes it vanish.
  const [message, setMessage] = useState<string | null>(null);

  // Raise a toast. Kept as a named function so consumers call show(msg)
  // without knowing it is backed by setState.
  function show(nextMessage: string) {
    setMessage(nextMessage);
  }

  // Clear the current toast. Passed to <Toast> as onDismiss, so the toast's
  // own auto-dismiss timer unmounts it here.
  function dismiss() {
    setMessage(null);
  }

  return (
    <ToastContext.Provider value={{ show: show }}>
      {children}
      {message !== null && <Toast message={message} onDismiss={dismiss} />}
    </ToastContext.Provider>
  );
}

// Reads the shared toast context. Throws if called outside a ToastProvider so
// a missing provider fails loudly during development rather than silently
// returning undefined — same guard as useTheme.
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}
