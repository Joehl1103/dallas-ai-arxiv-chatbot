# On-demand ingestion plan (not implemented)

This is a planning document only — no code in this PR implements ingestion
on demand. It sketches what would need to change across the stack to let a
user submit an arXiv/ar5iv ID from the frontend and have it ingested live.

## Frontend (app-frontend)
- A form/input on the Sources page accepting an arXiv ID or URL
- Client-side arXiv ID format validation (e.g. `\d{4}\.\d{4,5}`) before submit
- A loading state while ingestion runs (the backend allows up to 10 minutes
  per the existing `ingestApi` comment)
- Success/error feedback reusing the existing `IngestResult`/`IngestError`
  pattern that was removed from the always-on Sources view but could be
  reintroduced scoped to this on-demand flow
- Refresh the source list after a successful ingest so the new paper appears
  without a full page reload

## app-backend
- A route (e.g. `POST /api/ingest`) already exists and proxies to the agent
  service's `/ingest` endpoint — this plumbing is largely reusable
- Needs request validation/rate-limiting if this becomes user-facing, since
  ingestion is expensive (LLM + embedding calls) and currently has no
  per-request cost guard

## agent-service
- `POST /ingest` and `POST /ingest/sentence-window` already accept custom
  `arxiv_ids`, so the core ingestion pipeline doesn't need new endpoints
- Needs a duplicate-guard beyond `force`, e.g. surfacing "already indexed"
  as a distinct, non-error response so the frontend can show it as info
  rather than a failure
- Needs a way to report per-paper progress if ingestion of multiple ids is
  ever exposed as one on-demand call (today it's all-or-nothing per batch)

## Open questions
- Should ingestion be gated by an admin flag, or fully open to any user
  given the LLM/embedding cost per ingest?
- Should the frontend support ar5iv-format URLs directly, or only bare
  arXiv ids with the frontend resolving the URL?
- What's the UX when someone submits a duplicate id? Silent skip, or an
  explicit "already in the corpus, want to link to it?" message?