// chat-page/chat-header.tsx

import AppNav from "@/components/app-nav";
import { MODEL_NAME } from "@/lib/constants";

/**
 * Static header: a left-aligned logo badge + wordmark + model line, 56 px
 * tall with a bottom border. AppNav (hamburger menu + theme toggle) is
 * pushed to the far right via margin-left: auto so navigation stays
 * reachable without disturbing the mockup's left-aligned brand block.
 */
export default function ChatHeader() {
  return (
    <header
      className="flex h-14 shrink-0 items-center border-b border-border"
      style={{ gap: "10px", padding: "0 18px" }}
    >
      {/* Logo badge: 28x28 rounded square, primary background, centered glyph */}
      <div
        className="flex shrink-0 items-center justify-center rounded-[8px] bg-primary text-primary-foreground"
        style={{ width: "28px", height: "28px", fontSize: "15px" }}
        aria-hidden="true"
      >
        ✦
      </div>

      {/* Wordmark: 14px/600 */}
      <p className="font-semibold" style={{ fontSize: "14px" }}>
        arxiv.chat
      </p>

      {/* Model line: 11px, muted, small left gap from the wordmark */}
      <p
        className="text-muted-foreground"
        style={{ fontSize: "11px", marginLeft: "2px" }}
      >
        {MODEL_NAME} · Ollama · Deep Agent
      </p>

      <div style={{ marginLeft: "auto" }}>
        <AppNav />
      </div>
    </header>
  );
}
