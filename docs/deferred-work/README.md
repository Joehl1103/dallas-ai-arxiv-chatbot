# Deferred work

Patches for work that was **intentionally split out** of the CI/pytest PR
(branch `claude/pr-36-review-ci-tests-gf9a7h`) so each concern could land as its
own reviewable unit. These are captured from commits that were removed from the
clean branch; each has a tracking GitHub issue.

| Patch | Tracking issue | What it is |
| ----- | -------------- | ---------- |
| `greeting-flow.patch` | #42 | Test coverage for the Gate 1 greeting flow (the greeting *implementation* already merged in #36), plus cleanup of the pre-existing `main.py` dead line + duplicated reply string. |
| `ollama-error-handling.patch` | #38 (Part 1) | The Ollama-unreachable **503 slice**: `ProviderUnavailableError` → agent 503 → backend 503 (clean message, no ingest hint) → frontend renders it. |

## Applying a patch

From the repo root, on a fresh branch off `master`:

```bash
git apply docs/deferred-work/<name>.patch
```

The patches were taken with `git show <commit>`, so they include the original
commit context. If `git apply` reports drift against a moved `master`, fall back
to re-implementing from the Acceptance Criteria on the tracking issue — the AC is
the source of truth, the patch is a convenience.
