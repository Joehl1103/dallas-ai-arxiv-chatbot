# Reference Sidebar — plan (#54)

## Problem

The chat page's reference sidebar shipped as a bare list of arXiv id strings.
The reference design (`ArXiv RAG Chat Minimal.dc.html` mock) shows rich rows:
a status dot, paper title, arXiv id (mono), and an expandable description.

## Decision — split into two issues (separate concerns)

### #54 (this issue) — interim, frontend-only
Sidebar rows show the real paper **title + arXiv id (mono)**, styled per the
design. Titles come from a small static map (`CORPUS_PAPERS` in
`lib/arxiv-ids.ts`), keyed by arXiv id, clearly marked interim. **No** fabricated
tag, description, or status indicator — the design's status dot and expandable
abstract are deferred because both need real data. Whole-panel collapse/expand
is preserved.

### #65 (follow-up) — dynamic arXiv fetch
Replace the static title map with live metadata (title, abstract, authors) from
the arXiv Atom API (`export.arxiv.org/api/query?id_list=<ids>`) via a new
agent-service route + backend proxy, plus real per-paper indexed status
(`GET /papers`). The status dot and row-expand affordance from the design land
there, backed by real data. Built as the reusable fetch seam for future
on-demand ingestion (paste any real arXiv id → preview → ingest).

## What shipped for #54

- `lib/arxiv-ids.ts`: added `CorpusPaper` type + `CORPUS_PAPERS` (id + title);
  `HARDCODED_ARXIV_IDS` now derived from it so the ingest page stays in sync.
- `reference-sidebar/index.tsx`: rows render title + mono arXiv id; panel
  collapse toggle unchanged.
- `reference-sidebar.test.tsx`: assert the rendered rows (title + id) against
  the `CORPUS_PAPERS` fixture instead of the old id-only list.

## Acceptance criteria (#54)

- [ ] Sidebar rows show the real paper title + arXiv id (mono), per the design
      (minus status dot and expand → #65).
- [ ] Title comes from a static map keyed by arXiv id; a comment marks it
      interim and links #65.
- [ ] No fabricated tag, description, or status indicator.
- [ ] Whole-panel collapse/expand still works.
- [ ] Sidebar tests assert the rendered rows (title + id).
