"""Gather step: build bundle.json from the live repo state.

This module is the only place in issue_triage/ that shells out to `gh` and
`git`. It collects every open issue (except the report issue itself),
their linked pull requests, commits that reference them, and a compact
snapshot of recent repo activity, then writes it all to bundle.json for
judge.py to read.

All subprocess calls are wrapped in small functions (run_gh_json,
run_git_log) so a caller (or a future test) can monkeypatch them without
needing a real `gh`/`git` on PATH. This module is not unit tested directly
per the design spec — flags.py and render.py are the pure, tested layer —
but keeping the I/O calls behind named functions keeps this file honest
about where its side effects are.
"""

import json
import logging
import subprocess
from datetime import datetime, timezone

from flags import is_placeholder, merged_pr_open, stale_days
from render import REPORT_MARKER

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("issue_triage.gather")

# How many recent commit subjects to include in the repo snapshot. Kept
# small so the bundle stays compact enough for the Judge's context window.
RECENT_COMMIT_COUNT = 30

# Path to write the gathered bundle to. judge.py reads this file next.
BUNDLE_OUTPUT_PATH = "bundle.json"


def run_gh_json(args):
    """Run a `gh` CLI command and parse its stdout as JSON.

    args is the list of arguments after `gh`, e.g. ["issue", "list", ...].
    Raises subprocess.CalledProcessError if `gh` exits non-zero, and
    json.JSONDecodeError if the output is not valid JSON — both are
    allowed to propagate since gather.py has no work to do without gh.
    """
    command = ["gh"] + args
    logger.info("running gh command: %s", " ".join(args))
    result = subprocess.run(command, capture_output=True, text=True, check=True)
    parsed_output = json.loads(result.stdout)
    return parsed_output


def run_git_log(args):
    """Run a `git log` command and return its stdout as a list of lines.

    args is the list of arguments after `git log`, e.g.
    ["--oneline", "-30"]. Blank trailing lines are dropped.
    """
    command = ["git", "log"] + args
    logger.info("running git log command: %s", " ".join(args))
    result = subprocess.run(command, capture_output=True, text=True, check=True)
    lines = result.stdout.splitlines()
    return lines


def fetch_open_issues(run_gh_json_fn):
    """Fetch every open issue with the fields gather.py needs.

    Returns the raw list of issue dicts from `gh issue list --json`, before
    any filtering (the report issue is still in this list; the caller
    removes it) or flag computation.
    """
    fields = "number,title,body,labels,updatedAt"
    issues = run_gh_json_fn(
        ["issue", "list", "--state", "open", "--limit", "500", "--json", fields]
    )
    logger.info("fetched %d open issues", len(issues))
    return issues


def is_report_issue(issue):
    """Return True if this issue's body contains the hidden report marker.

    Used to exclude the triage report issue itself from analysis, so the
    agent never flags or overlaps-clusters its own output.
    """
    body = issue.get("body") or ""
    return REPORT_MARKER in body


def fetch_linked_prs(run_gh_json_fn, issue_number):
    """Fetch pull requests linked to a given issue, with merged/closed state.

    Uses `gh issue view --json closedByPullRequestsReferences`, which
    returns cross-referenced PRs along with their number and state. Returns
    a list of {"number": int, "merged": bool, "state": str} dicts.
    """
    fields = "closedByPullRequestsReferences"
    issue_detail = run_gh_json_fn(
        ["issue", "view", str(issue_number), "--json", fields]
    )
    raw_prs = issue_detail.get("closedByPullRequestsReferences") or []

    linked_prs = []
    for pr in raw_prs:
        linked_prs.append(
            {
                "number": pr.get("number"),
                "merged": pr.get("state") == "MERGED",
                "state": pr.get("state"),
            }
        )
    return linked_prs


def fetch_referencing_commits(run_git_log_fn, issue_number):
    """Fetch commit SHAs + subjects whose message references #<issue_number>.

    Uses `git log --grep` against the literal "#<n>" text, matched as a
    fixed string (not a regex) so issue numbers like "#7" do not
    accidentally match "#70", "#71", etc.
    """
    grep_pattern = "#" + str(issue_number)
    log_lines = run_git_log_fn(
        [
            "--fixed-strings",
            "--grep=" + grep_pattern,
            "--pretty=format:%h %s",
            "-20",
        ]
    )

    commits = []
    for line in log_lines:
        if line.strip() == "":
            continue
        sha, _, subject = line.partition(" ")
        commits.append({"sha": sha, "subject": subject})
    return commits


def build_issue_entry(issue, linked_prs, commits, now):
    """Assemble one issue's full bundle entry: raw fields + linked PRs +
    referencing commits + pre-computed deterministic flags.

    This is the pure assembly step — it takes already-fetched data and
    combines it with flags.py's pure functions, so the only I/O in the
    whole gather pipeline is in fetch_open_issues/fetch_linked_prs/
    fetch_referencing_commits above.
    """
    title = issue.get("title") or ""
    body = issue.get("body") or ""
    labels = extract_label_names(issue.get("labels") or [])
    updated_at = issue.get("updatedAt")

    entry = {
        "number": issue.get("number"),
        "title": title,
        "body": body,
        "labels": labels,
        "updatedAt": updated_at,
        "linked_prs": linked_prs,
        "commits": commits,
        "flags": {
            "merged_pr_open": merged_pr_open(linked_prs),
            "stale_days": stale_days(updated_at, now),
            "is_placeholder": is_placeholder(title, body, labels),
        },
    }
    return entry


def extract_label_names(raw_labels):
    """Turn gh's label objects ({"name": ..., "color": ...}) into a plain
    list of label name strings.
    """
    names = []
    for label in raw_labels:
        names.append(label.get("name"))
    return names


def build_repo_snapshot(run_git_log_fn):
    """Build the compact repo-activity snapshot the Judge uses to reason
    about whether an issue's described work is already done.

    Includes recent commit subjects and the file paths touched by those
    commits, deduplicated and capped so the bundle stays small.
    """
    commit_subject_lines = run_git_log_fn(
        ["--pretty=format:%s", "-" + str(RECENT_COMMIT_COUNT)]
    )
    changed_file_lines = run_git_log_fn(
        ["--name-only", "--pretty=format:", "-" + str(RECENT_COMMIT_COUNT)]
    )

    changed_file_paths = dedupe_preserving_order(changed_file_lines)

    snapshot = {
        "recent_commit_subjects": commit_subject_lines,
        "recently_changed_files": changed_file_paths,
    }
    return snapshot


def dedupe_preserving_order(items):
    """Remove blank entries and duplicates from a list of strings, keeping
    the first occurrence's position. Used to clean up `git log --name-only`
    output, which repeats file paths across commits and includes blank
    separator lines.
    """
    seen = set()
    deduped = []
    for item in items:
        if item.strip() == "":
            continue
        if item in seen:
            continue
        seen.add(item)
        deduped.append(item)
    return deduped


def build_bundle(run_gh_json_fn, run_git_log_fn, now):
    """Build the full bundle dict: every open issue (minus the report
    issue) plus a repo snapshot. This is the top-level orchestration
    function that main() calls.
    """
    all_open_issues = fetch_open_issues(run_gh_json_fn)

    issue_entries = []
    for issue in all_open_issues:
        if is_report_issue(issue):
            logger.info("excluding report issue #%s from bundle", issue.get("number"))
            continue

        issue_number = issue.get("number")
        linked_prs = fetch_linked_prs(run_gh_json_fn, issue_number)
        commits = fetch_referencing_commits(run_git_log_fn, issue_number)
        entry = build_issue_entry(issue, linked_prs, commits, now)
        issue_entries.append(entry)

    repo_snapshot = build_repo_snapshot(run_git_log_fn)

    bundle = {"issues": issue_entries, "repo_snapshot": repo_snapshot}
    return bundle


def main():
    """Entry point: gather the bundle from the live repo and write it to
    bundle.json for judge.py to pick up.
    """
    now = datetime.now(timezone.utc)
    bundle = build_bundle(run_gh_json, run_git_log, now)

    with open(BUNDLE_OUTPUT_PATH, "w") as bundle_file:
        json.dump(bundle, bundle_file, indent=2)

    logger.info(
        "wrote %d issues to %s", len(bundle["issues"]), BUNDLE_OUTPUT_PATH
    )


if __name__ == "__main__":
    main()
