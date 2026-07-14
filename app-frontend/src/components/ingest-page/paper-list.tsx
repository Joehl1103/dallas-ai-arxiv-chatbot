// ingest-page/paper-list.tsx
//
// Renders the corpus's papers by real title (from useCorpus / GET
// /api/corpus, issue #65) instead of a hardcoded id list, each with a
// status pill reflecting the real ingestApi call's lifecycle.

import type { CorpusPaper } from "@/lib/types";

// The status pill shown per paper, driven by the real ingestApi call's
// lifecycle (not a simulated per-file progression — the backend ingests the
// whole batch in one call, so every paper shares the same phase):
//   - "idle": before the call starts, no pill shown
//   - "queued": the call is in flight (no per-paper granularity is reported)
//   - "ingested": this paper was newly indexed by the last successful call
//   - "already indexed": this paper was already in the vector store
export type PaperStatus = "idle" | "queued" | "ingested" | "already-indexed";

// Maps a status to its pill's text + color classes, matching the design's
// status-pill treatment.
function pillClasses(status: PaperStatus): string {
  switch (status) {
    case "ingested":
      return "border-green-500/30 bg-green-500/10 text-green-500";
    case "already-indexed":
      return "border-border bg-accent text-muted-foreground";
    case "queued":
      return "border-border bg-accent text-muted-foreground";
    case "idle":
      return "border-border bg-accent text-muted-foreground";
  }
}

function pillLabel(status: PaperStatus): string {
  switch (status) {
    case "ingested":
      return "ingested";
    case "already-indexed":
      return "already indexed";
    case "queued":
      return "queued";
    case "idle":
      return "";
  }
}

/**
 * The list of papers that will be sent to the ingest endpoint, each with a
 * status pill reflecting the real ingestApi call's lifecycle (see
 * `statusFor`, passed down from the page). Renders the paper's real title;
 * the arXiv id still shows underneath in mono, matching the prior layout.
 */
export default function PaperList({
  papers,
  statusFor,
}: {
  papers: CorpusPaper[];
  statusFor: (id: string) => PaperStatus;
}) {
  return (
    <section>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">
        Papers to ingest
      </p>
      <ul className="flex flex-col gap-2">
        {papers.map((paper) => {
          const status = statusFor(paper.arxiv_id);
          return (
            <li
              key={paper.arxiv_id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-3"
            >
              {/* Document glyph, matches the design's 📄 icon tile */}
              <div
                aria-hidden="true"
                className="flex h-[42px] w-[34px] shrink-0 items-center justify-center rounded-md border border-border bg-accent text-[15px]"
              >
                📄
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{paper.title}</p>
                <p
                  className="truncate text-[11px] text-muted-foreground"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  arXiv:{paper.arxiv_id}
                </p>
              </div>
              {status !== "idle" && (
                <span
                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium ${pillClasses(status)}`}
                >
                  {pillLabel(status)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
