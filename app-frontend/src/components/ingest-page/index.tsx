// ingest-page/index.tsx
//
// Stub ingest page: a scaffold for the future PDF-ingestion UI. Today it
// shows the corpus's papers (real titles, from useCorpus / GET /api/corpus,
// issue #65) and a dropzone that POSTs their ids to the backend's
// /api/ingest, rendering the loading / result / error states plus a success
// toast. Every sub-component is a direct child of the page, so each lives in
// its own flat file in this folder.

import { useState } from "react";
import IngestHeader from "./ingest-header";
import PaperList from "./paper-list";
import Dropzone from "./dropzone";
import IngestResult from "./ingest-result";
import IngestError from "./ingest-error";
import Toast from "@/components/ui/toast";
import { useCorpus } from "@/hooks/use-corpus";
import { ingestApi } from "@/lib/api";
import type { IngestResponse } from "@/lib/types";
import type { PaperStatus } from "./paper-list";

// The ingest call's lifecycle, driving which result panel renders.
type IngestStatus = "idle" | "loading" | "success" | "error";

/**
 * IngestPage: header + centered column with the ingest dropzone, the paper
 * list with per-paper status pills, the result/error panel, and a success
 * toast.
 */
export default function IngestPage() {
  const {
    papers,
    isLoading: isCorpusLoading,
    error: corpusError,
  } = useCorpus();
  const [status, setStatus] = useState<IngestStatus>("idle");
  const [result, setResult] = useState<IngestResponse | null>(null);
  const [showToast, setShowToast] = useState(false);

  async function runIngest() {
    const arxivIds = papers.map((paper) => paper.arxiv_id);
    if (arxivIds.length === 0) {
      return;
    }

    setStatus("loading");
    setResult(null);
    try {
      const response = await ingestApi({ arxiv_ids: arxivIds });
      setResult(response);
      setStatus("success");
      setShowToast(true);
    } catch {
      setStatus("error");
    }
  }

  const isLoading = status === "loading";

  // The pill each paper row shows, derived from the real ingestApi
  // lifecycle: no per-paper granularity is reported mid-call, so every
  // paper shows "queued" while the batch call is in flight; once it
  // resolves, each paper's real outcome (newly indexed vs. already
  // indexed) comes from the response's indexed/skipped_already_indexed
  // lists.
  function statusFor(id: string): PaperStatus {
    if (status === "loading") {
      return "queued";
    }
    if (status === "success" && result) {
      if (result.indexed.includes(id)) {
        return "ingested";
      }
      if (result.skipped_already_indexed.includes(id)) {
        return "already-indexed";
      }
    }
    return "idle";
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <IngestHeader />

      {/* Content: centered column, max-width 640px, matching the chat page */}
      <div className="flex flex-1 flex-col overflow-y-auto">
        <div
          className="mx-auto flex w-full flex-col gap-3"
          style={{ maxWidth: "640px", padding: "20px" }}
        >
          <Dropzone onIngest={runIngest} isLoading={isLoading} />

          {isCorpusLoading && (
            <p className="text-xs text-muted-foreground">Loading papers…</p>
          )}
          {!isCorpusLoading && corpusError && (
            <p className="text-xs text-destructive">
              Couldn't load papers.
            </p>
          )}
          {!isCorpusLoading && !corpusError && (
            <PaperList papers={papers} statusFor={statusFor} />
          )}

          {status === "success" && result && <IngestResult result={result} />}
          {status === "error" && <IngestError />}
        </div>
      </div>

      {showToast && result && (
        <Toast
          message={`Ingested ${result.requested.length} papers`}
          onDismiss={() => setShowToast(false)}
        />
      )}
    </div>
  );
}
