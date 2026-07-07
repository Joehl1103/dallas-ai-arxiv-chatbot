// ingest-page/ingest-error.tsx

/**
 * Error panel shown when the ingest call fails; the main button doubles as
 * the retry affordance.
 */
export default function IngestError() {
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
