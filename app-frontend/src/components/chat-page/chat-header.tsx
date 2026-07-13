// chat-page/chat-header.tsx

import AppNav from "@/components/app-nav";

/**
 * Static header: the hamburger nav on the left, title + subtitle centered
 * absolutely (per the design), 56 px tall with a bottom border. Text is
 * presentational demo text — no wiring needed.
 */
export default function ChatHeader() {
  return (
    <header className="relative flex h-14 shrink-0 items-center border-b border-border px-[18px]">
      <AppNav />
      <div className="pointer-events-none absolute left-1/2 top-1/2 max-w-[60%] -translate-x-1/2 -translate-y-1/2 text-center">
        {/* Title: 14px/600, truncates */}
        <p
          className="truncate text-sm font-semibold leading-tight"
          style={{ fontSize: "14px" }}
        >
          DPR vs sparse retrieval
        </p>
        {/* Subtitle: 11px, muted */}
        <p
          className="text-muted-foreground leading-tight"
          style={{ fontSize: "11px" }}
        >
          qwen2.5:7b · Ollama · 5 agents
        </p>
      </div>
    </header>
  );
}
