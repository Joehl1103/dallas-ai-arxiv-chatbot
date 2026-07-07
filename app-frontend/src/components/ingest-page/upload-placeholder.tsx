// ingest-page/upload-placeholder.tsx

/**
 * Placeholder for the future PDF-ingestion UI, so the upload flow has an
 * obvious home when it lands.
 */
export default function UploadPlaceholder() {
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
