"""Generate summary cards for all default papers missing from the store."""

from __future__ import annotations

import json
import sys
import time

from app.agents.summarizer import summarize_paper

TARGET_IDS = [
    "2002.08909",  # REALM
    "2005.11401",  # RAG
    "2007.01282",  # FiD
    "2310.11511",  # Self-RAG
]


def main() -> int:
    results: list[dict] = []
    for arxiv_id in TARGET_IDS:
        print(f"\n=== Summarizing {arxiv_id} ===", flush=True)
        started = time.perf_counter()
        summary = summarize_paper(arxiv_id, force_refresh=False)
        if summary is None:
            print(f"SKIP {arxiv_id}: not indexed", flush=True)
            results.append({"arxiv_id": arxiv_id, "status": "not_indexed"})
            continue
        elapsed = time.perf_counter() - started
        print(f"Done {arxiv_id} in {elapsed:.1f}s (cached={summary.cached})", flush=True)
        print(json.dumps(summary.fields.model_dump(), indent=2), flush=True)
        results.append(
            {
                "arxiv_id": arxiv_id,
                "status": "ok",
                "cached": summary.cached,
                "title": summary.title,
                "fields": summary.fields,
            }
        )
    print("\n=== Batch complete ===", flush=True)
    for item in results:
        print(f"{item['arxiv_id']}: {item['status']}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
