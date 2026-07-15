# Contributing

## Environment

- Node.js `>=20.19.0` for `app-frontend/` and `app-backend/` (matches CI, which
  runs Node 20). Check your version with `node -v` before installing.
- `.editorconfig` at the repo root sets line endings (LF), final newline, and
  UTF-8 without a BOM. Most editors (VS Code, JetBrains, Vim with a plugin)
  apply it automatically — no setup needed. If your editor doesn't support it,
  double-check new files don't have a BOM or missing trailing newline before
  committing.

## Installing dependencies

Always use `npm install` (not a hand-edited `package.json` or
`package-lock.json`) when adding or updating a dependency, then commit both
files together. Before pushing, run `npm ci` locally in the package you
changed — it installs strictly from the lockfile and will fail loudly if the
lockfile has drifted from `package.json`, the same check CI runs. Catching
that locally saves a round trip through CI.

```bash
cd app-frontend   # or app-backend
npm ci
```

## Pull requests

- Every PR should be tied to a GitHub issue.
- Please request a review after pushing a new branch and address CI / AI review.
- Every PR should pass CI. Please fix before requesting a review.
- CodeRabbit and an automated review bot comment on PRs; address or
  consciously dismiss each finding before merging. Please fix before requesting a review.
