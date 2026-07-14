"""Unit tests for flags.py — the pure deterministic-flag functions.

These tests run fully offline: flags.py does no I/O, so there is nothing to
mock. Each test picks one function and checks it against hand-built inputs
that mirror the shape gather.py will eventually produce (see
fixtures/bundle.json for a realistic end-to-end example of that shape).
"""

from datetime import datetime, timedelta, timezone

import pytest

from flags import is_placeholder, merged_pr_open, stale_days


class TestMergedPrOpen:
    """merged_pr_open(linked_prs) -> bool

    True when at least one linked pull request has already been merged but
    the issue itself is still open. This is the deterministic safety-net
    signal for "the work landed, someone forgot to close the issue".
    """

    def test_true_when_a_linked_pr_is_merged(self):
        linked_prs = [{"number": 101, "merged": True, "state": "MERGED"}]
        assert merged_pr_open(linked_prs) is True

    def test_false_when_no_linked_prs(self):
        linked_prs = []
        assert merged_pr_open(linked_prs) is False

    def test_false_when_linked_prs_are_open_not_merged(self):
        linked_prs = [{"number": 202, "merged": False, "state": "OPEN"}]
        assert merged_pr_open(linked_prs) is False

    def test_true_when_only_one_of_several_prs_is_merged(self):
        linked_prs = [
            {"number": 1, "merged": False, "state": "CLOSED"},
            {"number": 2, "merged": True, "state": "MERGED"},
        ]
        assert merged_pr_open(linked_prs) is True


class TestStaleDays:
    """stale_days(updated_at, now) -> int

    Whole number of days since the issue's last update, measured against an
    explicitly-passed "now" so the test does not depend on wall-clock time.
    """

    def test_zero_days_when_updated_right_now(self):
        now = datetime(2026, 7, 14, tzinfo=timezone.utc)
        updated_at = "2026-07-14T00:00:00Z"
        assert stale_days(updated_at, now) == 0

    def test_counts_whole_days_elapsed(self):
        now = datetime(2026, 7, 14, tzinfo=timezone.utc)
        ten_days_ago = now - timedelta(days=10)
        updated_at = ten_days_ago.strftime("%Y-%m-%dT%H:%M:%SZ")
        assert stale_days(updated_at, now) == 10

    def test_handles_iso_timestamp_with_fractional_seconds(self):
        # July 1 12:34:56.789 to July 14 00:00:00 is 12 days and ~11.5
        # hours — datetime.timedelta.days truncates the partial day, so
        # this should land on 12, not 13.
        now = datetime(2026, 7, 14, tzinfo=timezone.utc)
        updated_at = "2026-07-01T12:34:56.789Z"
        assert stale_days(updated_at, now) == 12


class TestIsPlaceholder:
    """is_placeholder(title, body, labels) -> bool

    True when an issue looks like it was filed but never fleshed out: an
    empty/very short body, a title that still says "[Placeholder", or an
    issue with no labels and no visible Acceptance Criteria section.
    """

    def test_true_for_empty_body(self):
        assert is_placeholder(title="Add feature", body="", labels=[]) is True

    def test_true_for_placeholder_title(self):
        result = is_placeholder(
            title="[Placeholder] token streaming",
            body="Some body text that is long enough to not look empty on its own.",
            labels=["enhancement"],
        )
        assert result is True

    def test_false_for_well_formed_issue(self):
        body = (
            "## Summary\nAdd token streaming to the chat endpoint.\n\n"
            "## Acceptance Criteria\n- [ ] Backend streams tokens\n"
            "- [ ] Frontend renders incrementally\n"
        )
        result = is_placeholder(
            title="Add token streaming to /api/chat",
            body=body,
            labels=["enhancement", "backend"],
        )
        assert result is False

    def test_true_for_no_labels_and_no_acceptance_criteria(self):
        body = "We should probably look into this at some point."
        result = is_placeholder(title="Investigate slow queries", body=body, labels=[])
        assert result is True

    def test_false_when_labels_present_even_without_ac_section(self):
        body = "We should probably look into this at some point but it's tracked."
        result = is_placeholder(
            title="Investigate slow queries", body=body, labels=["bug"]
        )
        assert result is False
