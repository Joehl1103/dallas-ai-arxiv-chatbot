"""Precompute paper-graph data from stored summary cards + relationship insights."""

from __future__ import annotations

import json
import sys

from app.analytics import build_corpus_analytics, build_paper_correlation


def main() -> int:
    force = "--refresh" in sys.argv
    corpus = build_corpus_analytics()
    print(f"Corpus: {corpus.papers_with_summary}/{corpus.paper_count} papers summarized")
    print(f"Shared datasets across library: {len(corpus.shared_datasets)}")
    for item in corpus.shared_datasets:
        print(f"  - {item.name}: {', '.join(item.arxiv_ids)}")

    print("\nBuilding graph (summary-driven edges + relationship insights)...")
    graph = build_paper_correlation(force_refresh_insights=force)
    summary_edges = [
        p
        for p in graph.pairs
        if p.shared_dataset_count or p.shared_baseline_count or p.content_overlap > 0
    ]
    print(f"Summary links: {len(summary_edges)}")
    for pair in summary_edges:
        ds = ", ".join(pair.shared_datasets) or "—"
        bl = ", ".join(pair.shared_baselines) or "—"
        print(
            f"  {pair.paper_a} ↔ {pair.paper_b} | "
            f"overlap={pair.content_overlap:.0%} | datasets: {ds} | baselines: {bl}"
        )
        if pair.relationship_insight:
            print(f"    → {pair.relationship_insight}")

    out_path = "summary_graph.json"
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(graph.model_dump(), fh, indent=2)
    print(f"\nWrote {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
