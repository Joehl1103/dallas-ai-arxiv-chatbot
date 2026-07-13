// home-page/hero.tsx
//
// The centered hero: ✦ tile, "arxiv.chat" mono eyebrow, headline, subtitle,
// and the two CTAs. CTAs are react-router Links (not raw <a href>s) so
// client-side navigation stays a single-page transition, styled with the
// same buttonVariants classes the rest of the app's buttons use.

import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function Hero() {
  return (
    <div className="flex max-w-[560px] flex-col items-center text-center">
      {/* ✦ tile */}
      <div className="flex h-16 w-16 items-center justify-center rounded-[18px] border border-border bg-card text-[28px]">
        ✦
      </div>

      {/* Mono eyebrow */}
      <div
        className="mt-6 font-mono text-xs font-medium tracking-[0.14em] text-muted-foreground/70 uppercase"
      >
        arxiv.chat
      </div>

      {/* Headline */}
      <h1 className="mt-3.5 text-[34px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">
        Ask your arXiv papers, get answers that cite their sources.
      </h1>

      {/* Subtitle */}
      <p className="mt-4.5 max-w-[460px] text-[15px] leading-[1.65] text-muted-foreground text-pretty">
        A rag chatbot that ingests and grounds its llm responses in
        arXiv.org papers.
      </p>

      {/* CTAs */}
      <div className="mt-7.5 flex flex-wrap justify-center gap-3">
        <Link
          to="/chat"
          className={cn(
            buttonVariants({ variant: "default" }),
            "h-[42px] gap-2 rounded-[11px] px-5 text-sm font-semibold",
          )}
        >
          Start chatting <span className="text-[15px]">→</span>
        </Link>
        <Link
          to="/ingest"
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-[42px] gap-2 rounded-[11px] px-5 text-sm font-medium",
          )}
        >
          Manage papers
        </Link>
      </div>
    </div>
  );
}
