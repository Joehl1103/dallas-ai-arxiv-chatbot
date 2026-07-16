// sources-page/ingest-button.tsx
//
// Button that triggers ingestion of the default seed set (POST /api/ingest
// with an empty body) and notifies the caller when it succeeds so the
// Sources list can re-fetch. Ingestion is slow (minutes), so the button
// disables itself and shows an in-progress label for the whole call. Its
// pending/error state is kept local (useState) rather than lifted into the
// page, so SourcesPage stays a simple layout component.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ingestApi } from "@/lib/api";

/**
 * IngestButton: triggers corpus ingestion and calls `onIngested` once it
 * completes successfully. Shows an inline error message (never window.alert)
 * if ingestion fails, and re-enables itself either way.
 */
export default function IngestButton({
  onIngested,
}: {
  onIngested: () => void;
}) {
  const [isIngesting, setIsIngesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Kick off ingestion of the default seed set. The empty request body tells
  // the backend to fall back to its default arxiv_ids list.
  async function handleClick() {
    setIsIngesting(true);
    setError(null);
    try {
      await ingestApi({});
      onIngested();
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : "Ingestion failed.";
      setError(message);
    } finally {
      setIsIngesting(false);
    }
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
