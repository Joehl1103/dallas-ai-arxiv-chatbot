# Deferred work

Patches for work that was **intentionally split out** of the CI/pytest PR
(branch `claude/pr-36-review-ci-tests-gf9a7h`) so each concern could land as its
own reviewable unit. These are captured from commits that were removed from the
clean branch; each has a tracking GitHub issue.

| Patch | Tracking issue | What it is |
| ----- | -------------- | ---------- |
| `greeting-flow.patch` | #42 | Test coverage for the Gate 1 greeting flow (the greeting *implementation* already merged in #36), plus cleanup of the pre-existing `main.py` dead line + duplicated reply string. |
| `ollama-error-handling.patch` | #38 (Part 1) | The Ollama-unreachable **503 slice**: `ProviderUnavailableError` → agent 503 → backend 503 (clean message, no ingest hint) → frontend renders it. |

**These patches are stacked, not independent.** They were captured in this
order from the removed branch, and `ollama-error-handling.patch` was taken
*after* `greeting-flow.patch`'s changes were already applied — both touch
`agent-service/tests/test_ask_flow.py` and
`test/integration/helpers/fake-agent.ts`, and the second patch's hunks for
those two files assume the first patch's content is already present. Apply
`greeting-flow.patch` first (issue #42) before attempting
`ollama-error-handling.patch` (issue #38); applying #38's patch to a bare
`master` will fail on those two files.

## Applying a patch

From the repo root, on a fresh branch off `master`:

```bash
git apply docs/deferred-work/greeting-flow.patch
# then, on top of that:
git apply docs/deferred-work/ollama-error-handling.patch
```

If you only want #38 and #42 hasn't landed yet, apply `greeting-flow.patch`
first anyway to get its state, or re-implement #38 from its Acceptance
Criteria instead of patching the shared files by hand.

The patches were taken with `git show <commit>`, so they include the original
commit context. If `git apply` reports drift against a moved `master`, fall back
to re-implementing from the Acceptance Criteria on the tracking issue — the AC is
the source of truth, the patch is a convenience.
