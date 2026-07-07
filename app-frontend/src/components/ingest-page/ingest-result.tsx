// ingest-page/ingest-result.tsx

import type { IngestResponse } from "@/lib/types";

/**
 * Success panel: summarizes what the ingest call did.
 */
export default function IngestResult({ result }: { result: IngestResponse }) {
  return (
    <div
      className="bg-card border border-border text-card-foreground text-sm"
      style={{ borderRadius: "14px", padding: "12px 15px" }}
      role="status"
    >
      <p className="font-medium">Ingest complete</p>
      <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
        <li>
          Indexed: {result.indexed.length ? result.indexed.join(", ") : "none"}
        </li>
        <li>
          Skipped (already indexed):{" "}
          {result.skipped_already_indexed.length
            ? result.skipped_already_indexed.join(", ")
            : "none"}
        </li>
        <li>
          Papers loaded: {result.papers_loaded} · Chunks: {result.total_chunks}
        </li>
      </ul>
    </div>
  );
}
