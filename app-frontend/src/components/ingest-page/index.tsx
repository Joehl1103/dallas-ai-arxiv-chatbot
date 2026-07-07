// ingest-page/index.tsx
//
// Stub ingest page: a scaffold for the future PDF-ingestion UI. Today it
// shows a hardcoded list of arXiv IDs and a button that POSTs them to the
// backend's /api/ingest, rendering the loading / result / error states.
// The stateless panels live in panels.tsx; the header stays here.

import { useState } from "react";
import AppNav from "@/components/app-nav";
import {
  PaperList,
  UploadPlaceholder,
  IngestResult,
  IngestError,
} from "./panels";
import { HARDCODED_ARXIV_IDS } from "./arxiv-ids";
import { Button } from "@/components/ui/button";
import { ingestApi } from "@/lib/api";
import type { IngestResponse } from "@/lib/types";

// Re-export the seed corpus so existing imports from "@/components/ingest-page"
// (e.g. the test file) keep working.
export { HARDCODED_ARXIV_IDS } from "./arxiv-ids";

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
