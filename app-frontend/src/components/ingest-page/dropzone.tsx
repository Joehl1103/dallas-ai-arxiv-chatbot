// ingest-page/dropzone.tsx
//
// The dashed dropzone that triggers ingestion, per the design. There is no
// real drag-and-drop PDF upload yet (see CLAUDE.md's open issues) — clicking
// it runs the same real ingestApi call the old "Ingest papers" button did,
// against the hardcoded arXiv-id seed corpus. Kept as a <button> (not a
// styled <div onClick>) so it stays keyboard- and screen-reader-accessible,
// and so the existing "ingest papers" accessible name keeps working.

export default function Dropzone({
  onIngest,
  isLoading,
}: {
  onIngest: () => void;
  isLoading: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onIngest}
      disabled={isLoading}
      aria-label={isLoading ? "Ingesting…" : "Ingest papers"}
      className="rounded-[14px] border-[1.5px] border-dashed border-border bg-card px-6 py-6.5 text-center disabled:cursor-not-allowed disabled:opacity-70"
    >
      <div
        aria-hidden="true"
        className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-accent text-xl"
      >
        ＋
      </div>
      <p className="text-sm font-medium">
        {isLoading ? "Ingesting…" : "Drop a PDF or paste an arXiv ID"}
      </p>
      <p
        className="mt-1.5 text-[11.5px] text-muted-foreground"
        style={{ fontFamily: "var(--font-mono)" }}
      >
        parse → chunk → embed → Qdrant
      </p>
    </button>
  );
}
