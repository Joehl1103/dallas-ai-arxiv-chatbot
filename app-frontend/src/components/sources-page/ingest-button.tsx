// sources-page/ingest-button.tsx
//
// Button that triggers ingestion of the default seed set (POST /api/ingest
// with an empty body) and notifies the caller when it succeeds so the
// Sources list can re-fetch. Ingestion is slow (minutes), so the button
// disables itself and shows an in-progress label for the whole call. Its
// pending/error state is kept local (useState) rather than lifted into the
// page, so SourcesPage stays a simple layout component.

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ingestApi } from "@/lib/api";

/**
 * IngestButton: triggers corpus ingestion and calls `onIngested` once it
 * completes successfully. Shows an inline error message (never window.alert)
 * if ingestion fails, and re-enables itself either way.
 */
export default function IngestButton({
  onIngested,
  onIngestStart,
}: {
  onIngested: () => void;
  // Fired the instant ingestion begins (before the network call), so the
  // caller can snapshot pre-ingest state — e.g. whether chat was still locked
  // (issue #97). Optional so other callers need not supply it.
  onIngestStart?: () => void;
}) {
  const [isIngesting, setIsIngesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Cancel any in-flight ingestion request if the button unmounts (e.g. the
  // user navigates away) — ingestion can take minutes, so we shouldn't try
  // to update state after the component is gone.
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Kick off ingestion of the default seed set. The empty request body tells
  // the backend to fall back to its default arxiv_ids list.
  async function handleClick() {
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Let the caller snapshot pre-ingest state before anything changes.
    if (onIngestStart) {
      onIngestStart();
    }

    setIsIngesting(true);
    setError(null);
    try {
      await ingestApi({}, controller.signal);
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") {
        return;
      }
      const message =
        caught instanceof Error ? caught.message : "Ingestion failed.";
      setError(message);
      return;
    } finally {
      setIsIngesting(false);
    }
    onIngested();
  }

  return (
    <div className="flex flex-col gap-1">
      <Button
        variant="outline"
        size="sm"
        disabled={isIngesting}
        onClick={handleClick}
        className="self-start"
      >
        {isIngesting ? "Ingesting…" : "Ingest corpus"}
      </Button>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
