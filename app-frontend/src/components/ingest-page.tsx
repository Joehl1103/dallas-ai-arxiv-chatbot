// ingest-page.tsx
//
// Stub ingest page: a scaffold for the future PDF-ingestion UI. Today it
// shows a hardcoded list of arXiv IDs and a button that POSTs them to the
// backend's /api/ingest, rendering the loading / result / error states.

import { useState } from "react";
import AppNav from "@/components/app-nav";
import { Button } from "@/components/ui/button";
import { ingestApi } from "@/lib/api";
import type { IngestResponse } from "@/lib/types";

// The seed corpus. Mirrors the agent service's DEFAULT_ARXIV_IDS; this list
// is a placeholder until the page grows real PDF/ID input.
export const HARDCODED_ARXIV_IDS = [
  "2004.04906",
  "2002.08909",
  "2005.11401",
  "2007.01282",
  "2310.11511",
];

// The ingest call's lifecycle, driving which result panel renders.
type IngestStatus = "idle" | "loading" | "success" | "error";

/**
 * Static header matching the chat page's: title + subtitle left, app
 * navigation right.
 */
function IngestHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-[18px]">
      <div className="min-w-0">
        <p
          className="truncate text-sm font-semibold leading-tight"
          style={{ fontSize: "14px" }}
        >
          Ingest papers
        </p>
        <p
          className="text-muted-foreground leading-tight"
          style={{ fontSize: "11px" }}
        >
          Seed the vector store with the demo corpus
        </p>
      </div>
      <AppNav />
    </header>
  );
}

/**
 * The list of papers that will be sent to the ingest endpoint. Static rows —
 * selection/removal comes with the real ingestion UI.
 */
function PaperList() {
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
function UploadPlaceholder() {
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
function IngestResult({ result }: { result: IngestResponse }) {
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
function IngestError() {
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

// ─── Page root ────────────────────────────────────────────────────────────────

/**
 * IngestPage: header + centered column with the paper list, the ingest
 * action, its result/error, and the future-upload placeholder.
 */
export default function IngestPage() {
  const [status, setStatus] = useState<IngestStatus>("idle");
  const [result, setResult] = useState<IngestResponse | null>(null);

  async function runIngest() {
    setStatus("loading");
    setResult(null);
    try {
      const response = await ingestApi({ arxiv_ids: HARDCODED_ARXIV_IDS });
      setResult(response);
      setStatus("success");
    } catch {
      setStatus("error");
    }
  }

  const isLoading = status === "loading";

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <IngestHeader />

      {/* Content: centered column, max-width 720px, matching the chat page */}
      <div className="flex flex-1 flex-col overflow-y-auto">
        <div
          className="mx-auto flex w-full flex-col gap-6"
          style={{ maxWidth: "720px", padding: "24px" }}
        >
          <PaperList />

          {/* Action row: the ingest button + slow-call hint */}
          <div className="flex items-center gap-3">
            <Button variant="default" onClick={runIngest} disabled={isLoading}>
              {isLoading ? "Ingesting…" : "Ingest papers"}
            </Button>
            <p className="text-xs text-muted-foreground">
              {isLoading
                ? "Fetching, chunking, and embedding — this can take a few minutes."
                : "Downloads and indexes the papers; may take a few minutes."}
            </p>
          </div>

          {status === "success" && result && <IngestResult result={result} />}
          {status === "error" && <IngestError />}

          <UploadPlaceholder />
        </div>
      </div>
    </div>
  );
}
