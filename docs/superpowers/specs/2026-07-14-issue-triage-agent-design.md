# Issue Triage Agent — Design

**Issue:** #74
**Date:** 2026-07-14
**Status:** Approved, in implementation

## Purpose

A scheduled GitHub Action that regularly reviews **all open issues** and flags
drift between the issue tracker and the actual state of the repository. It
operates in a **propose + confirm** model: it writes suggested cleanup actions
to a single pinned report issue for the maintainer to review and act on. It
**never** mutates any other issue (no close, relabel, or comment).

The headline value is **content-based judgment**:

1. Semantic **overlap** between issues (e.g. several issues all describing the
   same "source display" work).
2. Issues whose described outcome is **already true in the repo** (done, even
   without a linked PR).

Deterministic date/PR checks are minor safety-net signals, demoted below the
content-based categories.

## Non-goals

- No auto-execution of any cleanup. Every finding is a suggestion + a copy-paste
  `gh` command.
- No changes to the app's three services (frontend / backend / agent-service).
  This is pure repo tooling.
- No new external vendor or secret — reuses the existing Nous Research
  connection (`NOUS_API_KEY`, `z-ai/glm-5.2`) already used by
  `nous-review-fallback.yml`.

## Architecture

Single workflow `.github/workflows/issue-triage.yml`, triggered by a daily cron
and `workflow_dispatch`. Three steps:

```
cron / manual dispatch
     │
     ▼
[1] Gather (deterministic gh + git)  ── open issues (excluding the report issue),
     │                                   their linked PRs (merged?), last-activity,
     │                                   labels, bodies, commits referencing each
     │                                   issue, + a compact repo snapshot
     ▼
[2] Judge (GLM-5.2 via Nous API)     ── receives the fact bundle, returns
     │                                   structured JSON findings (overlap,
     │                                   already-done, etc.) with evidence
     ▼
[3] Publish (gh)                     ── upsert body of the one pinned
                                        "🧹 Issue Triage Report" issue
```

### [1] Gather

A Python script (`.github/scripts/issue_triage/gather.py`) builds one compact
`bundle.json`. Per open issue:

- `number`, `title`, `body`, `labels`, `updatedAt`
- linked PRs with merged/closed state (GitHub timeline / cross-reference API)
- commits referencing the issue (`git log --grep="#<n>"`)
- pre-computed deterministic flags: `merged_pr_open`, `stale_days`,
  `is_placeholder` (empty body / `[Placeholder` title / no labels / no AC)

Plus a compact **repo snapshot**: recent commit subjects and changed file paths,
so the Judge can reason about "already done in the repo".

The report issue itself is excluded (found via the hidden marker) so it never
triages itself.

### [2] Judge

A call to `https://inference-api.nousresearch.com/v1` with `z-ai/glm-5.2`,
`NOUS_API_KEY` secret, OpenAI-compatible chat-completions shape (same endpoint
as the existing fallback). Structured JSON output is forced. Its primary jobs:

- **Overlap** — cluster issues describing the same/subsuming work, from bodies +
  titles (not just keyword matching).
- **Already-done** — issues whose outcome is already true in the repo snapshot.
- Sanity-check the deterministic flags.

If the API errors or returns unparseable output, the pipeline falls back to
**deterministic-only findings** and notes the LLM step was skipped.

### [3] Publish

Finds the existing report issue via a hidden `<!-- issue-triage-report -->`
marker (`gh issue list --search`), then edits it in place or creates it. Body is
grouped by category; each finding shows the issue link, rationale, evidence, and
a copy-pasteable `gh` command.

## Output contract (report body)

Categories in headline-priority order:

1. **🔀 Overlapping / duplicate** — cluster + rationale + quoted overlapping text
   + suggested `gh` (consolidate into lowest number, close rest with cross-link).
2. **✅ Likely already done** — issue + repo evidence (commit SHA / `file:line`) +
   suggested `gh issue close`.
3. **🔗 Merged-PR-but-open** — issue ↔ merged PR (deterministic).
4. **🏷️ Placeholder / unstructured** — missing body / AC / labels.
5. **🕸️ Low activity** — demoted minor list with dates.

Every finding carries **evidence** so "propose + confirm" is verifiable without
re-reading everything.

## Safety

- `GITHUB_TOKEN` scoped to `issues: write` + `contents: read` only. No PR-write,
  no ability to close other issues.
- The Judge gets read-only bundle data and can emit nothing but a report.
- Report issue excluded from its own analysis.
- Nous failure degrades gracefully to deterministic-only.

## Testing

The testable unit is the Python script, structured as pure functions over a
fixture `bundle.json`:

- **Unit tests** cover deterministic-flag computation and report rendering
  against a checked-in fixture — no network, no real API key. The Nous call and
  `gh` calls are injected.
- **Manual smoke** — one `workflow_dispatch` run, eyeball the published report.
  Belongs on the issue's AC checklist, not CI.

## Module layout

```
.github/
  workflows/issue-triage.yml         # cron + dispatch, permissions, steps
  scripts/issue_triage/
    gather.py                        # gh + git -> bundle.json
    judge.py                         # bundle.json -> findings (Nous call injected)
    render.py                        # findings -> report markdown
    publish.py                       # upsert report issue
    flags.py                         # deterministic flag computation (pure)
    test/
      fixtures/bundle.json           # checked-in sample
      test_flags.py
      test_render.py
```
