"""Deterministic flag computation for the issue triage agent.

Every function in this module is pure: given the same inputs, it always
returns the same output, and it never touches the network, the filesystem,
or the GitHub CLI. That is what makes this module easy to unit test (see
test/test_flags.py) and easy to reason about — gather.py calls these
functions once per issue while building bundle.json, and judge.py can trust
the flags without re-deriving them.
"""

from datetime import datetime, timezone

# Minimum body length (in characters) below which an issue body is treated
# as "effectively empty" for placeholder detection. Short enough that a
# one-line body still counts as content, but empty/near-empty bodies do not.
MIN_BODY_LENGTH_FOR_CONTENT = 20

# Substring we look for in a title to catch issues that were filed as a
# stub and never renamed once real content was added.
PLACEHOLDER_TITLE_MARKER = "[placeholder"

# Substring we look for in a body to detect a real Acceptance Criteria
# section, which is a strong signal the issue is well-formed.
ACCEPTANCE_CRITERIA_MARKER = "acceptance criteria"


def merged_pr_open(linked_prs):
    """Return True if any linked pull request has been merged.

    linked_prs is a list of dicts shaped like
    {"number": int, "merged": bool, "state": str}, as produced by
    gather.py from the GitHub API. An issue with at least one merged PR
    almost certainly represents work that already landed, so this flag is
    the deterministic safety-net signal for "merged but still open".
    """
    for pull_request in linked_prs:
        if pull_request.get("merged") is True:
            return True
    return False


def stale_days(updated_at, now):
    """Return the whole number of days between updated_at and now.

    updated_at is an ISO-8601 timestamp string as returned by the GitHub
    API (e.g. "2026-07-01T12:34:56Z"). now is a timezone-aware datetime,
    passed in explicitly rather than read from the system clock so the
    function stays pure and testable.
    """
    # GitHub timestamps use a trailing "Z" for UTC, but Python's
    # fromisoformat() before 3.11 does not accept "Z" directly — normalize
    # it to the "+00:00" offset form that fromisoformat() always accepts.
    normalized_timestamp = updated_at.replace("Z", "+00:00")
    updated_at_datetime = datetime.fromisoformat(normalized_timestamp)

    elapsed = now - updated_at_datetime
    whole_days_elapsed = elapsed.days
    return whole_days_elapsed


def is_placeholder(title, body, labels):
    """Return True if an issue looks like it was filed but never fleshed out.

    An issue is flagged as a placeholder when any of these are true:
      - the body is empty or very short (see MIN_BODY_LENGTH_FOR_CONTENT)
      - the title still contains a "[Placeholder" marker
      - the issue has no labels AND no visible Acceptance Criteria section

    The third condition is deliberately a conjunction (both missing labels
    and missing AC) so a labeled issue without an AC section, or an
    unlabeled issue that does have an AC section, is not flagged — either
    signal alone is enough evidence the issue was triaged by a human.
    """
    title_lowercase = title.lower()
    body_lowercase = body.lower()

    body_is_effectively_empty = len(body.strip()) < MIN_BODY_LENGTH_FOR_CONTENT
    title_has_placeholder_marker = PLACEHOLDER_TITLE_MARKER in title_lowercase
    has_no_labels = len(labels) == 0
    has_no_acceptance_criteria = ACCEPTANCE_CRITERIA_MARKER not in body_lowercase
    is_unlabeled_and_unstructured = has_no_labels and has_no_acceptance_criteria

    if body_is_effectively_empty:
        return True
    if title_has_placeholder_marker:
        return True
    if is_unlabeled_and_unstructured:
        return True
    return False
