// sources-page/source-list.tsx

import type { CorpusPaper } from "@/lib/arxiv-ids";

/**
 * Read-only list of the papers currently in the corpus: title, arXiv id,
 * and links out to the paper's arXiv and ar5iv pages.
 */
export default function SourceList({ papers }: { papers: CorpusPaper[] }) {
  return (
    <section>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">
        Papers in the corpus
      </p>

      <ul className="flex flex-col gap-2">
        {papers.map((paper) => (
          <li
            key={paper.arxivId}
            className="flex items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-3"
          >
            <div
              aria-hidden="true"
              className="flex h-[42px] w-[34px] shrink-0 items-center justify-center rounded-md border border-border bg-accent text-[15px]"
            >
              doc
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {paper.title}
              </p>
              <p className="truncate text-xs font-mono text-muted-foreground">
                arXiv:{paper.arxivId}
              </p>
            </div>

            <div className="flex shrink-0 gap-2 text-xs">
              <a
                href={`https://arxiv.org/abs/${paper.arxivId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border border-border bg-accent px-2 py-1 text-muted-foreground hover:text-foreground"
                aria-label={`View ${paper.title} on arXiv`}
              >
                arXiv
              </a>

              <a
                href={`https://ar5iv.org/abs/${paper.arxivId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border border-border bg-accent px-2 py-1 text-muted-foreground hover:text-foreground"
                aria-label={`View ${paper.title} on ar5iv`}
              >
                ar5iv
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}