// ingest-page/panels.tsx
//
// The presentational panels the ingest page composes: the paper list, the
// success and error result panels, and the future-upload placeholder. All
// four are stateless — the page root owns the ingest call and decides which
// panels render.

import { HARDCODED_ARXIV_IDS } from "./arxiv-ids";
import type { IngestResponse } from "@/lib/types";

/**
 * The list of papers that will be sent to the ingest endpoint. Static rows —
 * selection/removal comes with the real ingestion UI.
 */
export function PaperList() {
  return (
    <section>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">
        Papers to ingest
      </p>
      <ul className="flex flex-col">
        {HARDCODED_ARXIV_IDS.map((id) => (
          <li
            key={id}
            className="border-t border-border py-2 text-sm text-foreground"
          >
            arXiv:{id}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Placeholder for the future PDF-ingestion UI, so the upload flow has an
 * obvious home when it lands.
 */
export function UploadPlaceholder() {
  return (
    <section
      className="border border-dashed border-border text-center"
      style={{ borderRadius: "14px", padding: "24px 16px" }}
    >
      <p className="text-sm font-medium text-muted-foreground">
        PDF upload coming soon
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        This page will let you ingest your own PDFs. For now it ingests the
        fixed demo corpus above.
      </p>
    </section>
  );
}

/**
 * Success panel: summarizes what the ingest call did.
 */
export function IngestResult({ result }: { result: IngestResponse }) {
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

/**
 * Error panel shown when the ingest call fails; the main button doubles as
 * the retry affordance.
 */
export function IngestError() {
  return (
    <div
      className="border border-border text-sm text-destructive"
      style={{ borderRadius: "14px", padding: "12px 15px" }}
      role="alert"
    >
      Ingest failed. Check that the backend and agent service are running, then
      try again.
    </div>
  );
}
