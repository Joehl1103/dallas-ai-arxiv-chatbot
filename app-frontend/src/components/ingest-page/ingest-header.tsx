// ingest-page/ingest-header.tsx

import AppNav from "@/components/app-nav";

/**
 * Static header matching the chat page's: hamburger nav left, title +
 * subtitle centered absolutely.
 */
export default function IngestHeader() {
  return (
    <header className="relative flex h-14 shrink-0 items-center border-b border-border px-[18px]">
      <AppNav />
      <div className="pointer-events-none absolute left-1/2 top-1/2 max-w-[60%] -translate-x-1/2 -translate-y-1/2 text-center">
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
    </header>
  );
}
