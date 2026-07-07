// ingest-page/ingest-header.tsx

import AppNav from "@/components/app-nav";

/**
 * Static header matching the chat page's: title + subtitle left, app
 * navigation right.
 */
export default function IngestHeader() {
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
