// ingest-page/paper-list.tsx

import { HARDCODED_ARXIV_IDS } from "@/lib/arxiv-ids";

/**
 * The list of papers that will be sent to the ingest endpoint. Static rows —
 * selection/removal comes with the real ingestion UI.
 */
export default function PaperList() {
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
