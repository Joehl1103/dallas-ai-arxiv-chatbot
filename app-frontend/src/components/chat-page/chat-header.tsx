// chat-page/chat-header.tsx

import AppNav from "@/components/app-nav";

/**
 * Static header: title + subtitle, 56 px tall with a bottom border, plus the
 * app navigation on the right. Text is presentational demo text — no wiring
 * needed.
 */
export default function ChatHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-[18px]">
      <div className="min-w-0">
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
      <AppNav />
    </header>
  );
}
