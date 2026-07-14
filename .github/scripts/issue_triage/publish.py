"""Publish step: upsert the report body onto the pinned triage report issue.

Finds the existing report issue by searching for the hidden
"<!-- issue-triage-report -->" marker (the same marker render.py embeds in
every report body). If found, edits its body in place. If not found,
creates a new issue titled "🧹 Issue Triage Report".

All `gh` calls are wrapped in run_gh() so tests can inject a fake and never
run a real `gh` command. This module only ever touches the one report
issue — it never closes, relabels, or comments on any other issue, per the
design spec's safety guarantees.
"""

import json
import logging
import subprocess

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("issue_triage.publish")

REPORT_ISSUE_TITLE = "🧹 Issue Triage Report"

# The same marker render.py embeds in the report body. Used here as the
# search term to relocate the existing report issue across runs.
REPORT_SEARCH_MARKER = "issue-triage-report"


def run_gh(args):
    """Run a `gh` CLI command and return its stdout as a string.

    args is the list of arguments after `gh`, e.g. ["issue", "create", ...].
    Raises subprocess.CalledProcessError if `gh` exits non-zero.
    """
    command = ["gh"] + args
    logger.info("running gh command: %s", " ".join(args))
    result = subprocess.run(command, capture_output=True, text=True, check=True)
    return result.stdout


def find_existing_report_issue(run_gh_fn):
    """Search open issues for the hidden report marker and return its
    issue number, or None if no report issue exists yet.

    Uses `gh issue list --search` with the marker text, which GitHub's
    search indexes from the issue body. --json keeps the output small and
    machine-parseable.
    """
    output = run_gh_fn(
        [
            "issue",
            "list",
            "--state",
            "all",
            "--search",
            REPORT_SEARCH_MARKER,
            "--json",
            "number,title",
        ]
    )
    matches = json.loads(output)

    for match in matches:
        if match.get("title") == REPORT_ISSUE_TITLE:
            return match.get("number")

    return None


def update_existing_report_issue(run_gh_fn, issue_number, report_body):
    """Overwrite the body of the existing report issue in place."""
    run_gh_fn(["issue", "edit", str(issue_number), "--body", report_body])
    logger.info("updated existing report issue #%s", issue_number)


def create_new_report_issue(run_gh_fn, report_body):
    """Create the report issue for the first time."""
    run_gh_fn(
        [
            "issue",
            "create",
            "--title",
            REPORT_ISSUE_TITLE,
            "--body",
            report_body,
        ]
    )
    logger.info("created new report issue")


def publish_report(run_gh_fn, report_body):
    """Top-level publish step: find the report issue and update it, or
    create it if this is the first run.

    run_gh_fn is injected so tests can substitute a fake and never run a
    real `gh` command against a real repo.
    """
    existing_issue_number = find_existing_report_issue(run_gh_fn)

    if existing_issue_number is not None:
        update_existing_report_issue(run_gh_fn, existing_issue_number, report_body)
    else:
        create_new_report_issue(run_gh_fn, report_body)


def main():
    """Entry point: render.py's output (report.md) gets published via gh."""
    with open("report.md") as report_file:
        report_body = report_file.read()

    publish_report(run_gh, report_body)


if __name__ == "__main__":
    main()
