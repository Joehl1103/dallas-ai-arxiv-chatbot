"""Unit tests for publish.py — the `gh` CLI call is always faked here, so
these tests never spawn a real subprocess or mutate a real repo.

publish_report() takes an injected run_gh_fn parameter for the same reason
judge.py injects its Nous call: tests substitute a fake and record what
would have been run, instead of running it for real.
"""

import json

from publish import REPORT_ISSUE_TITLE, publish_report


class FakeGhCli:
    """Records every `gh` invocation it receives and returns a
    pre-programmed response for `issue list` searches, so tests can both
    control what publish.py "sees" and assert what it tried to do.
    """

    def __init__(self, existing_issues=None):
        self.existing_issues = existing_issues if existing_issues is not None else []
        self.calls = []

    def __call__(self, args):
        self.calls.append(args)

        if args[:2] == ["issue", "list"]:
            return json.dumps(self.existing_issues)

        return ""


class TestPublishReportCreatesWhenNoneExists:
    """When no report issue exists yet, publish_report() should create one
    with the exact expected title.
    """

    def test_creates_a_new_issue_when_search_finds_nothing(self):
        fake_gh = FakeGhCli(existing_issues=[])
        publish_report(fake_gh, report_body="# report body")

        create_calls = [call for call in fake_gh.calls if call[:2] == ["issue", "create"]]
        assert len(create_calls) == 1

    def test_created_issue_uses_the_expected_title(self):
        fake_gh = FakeGhCli(existing_issues=[])
        publish_report(fake_gh, report_body="# report body")

        create_call = fake_gh.calls[-1]
        title_index = create_call.index("--title") + 1
        assert create_call[title_index] == REPORT_ISSUE_TITLE

    def test_created_issue_body_matches_the_rendered_report(self):
        fake_gh = FakeGhCli(existing_issues=[])
        report_body = "# report body\n\nsome content"
        publish_report(fake_gh, report_body=report_body)

        create_call = fake_gh.calls[-1]
        body_index = create_call.index("--body") + 1
        assert create_call[body_index] == report_body


class TestPublishReportUpdatesWhenExists:
    """When a report issue already exists (found by title match on the
    search results), publish_report() should edit it in place rather than
    creating a duplicate.
    """

    def test_edits_the_existing_issue_instead_of_creating(self):
        fake_gh = FakeGhCli(
            existing_issues=[{"number": 99, "title": REPORT_ISSUE_TITLE}]
        )
        publish_report(fake_gh, report_body="# updated report")

        create_calls = [call for call in fake_gh.calls if call[:2] == ["issue", "create"]]
        edit_calls = [call for call in fake_gh.calls if call[:2] == ["issue", "edit"]]
        assert len(create_calls) == 0
        assert len(edit_calls) == 1

    def test_edit_targets_the_correct_issue_number(self):
        fake_gh = FakeGhCli(
            existing_issues=[{"number": 99, "title": REPORT_ISSUE_TITLE}]
        )
        publish_report(fake_gh, report_body="# updated report")

        edit_call = fake_gh.calls[-1]
        assert edit_call[2] == "99"

    def test_ignores_unrelated_issues_returned_by_search(self):
        # gh's search may return issues that merely mention the marker
        # word in a comment without being the actual report issue; only an
        # exact title match should count.
        fake_gh = FakeGhCli(
            existing_issues=[
                {"number": 5, "title": "Some unrelated issue mentioning triage"},
                {"number": 99, "title": REPORT_ISSUE_TITLE},
            ]
        )
        publish_report(fake_gh, report_body="# updated report")

        edit_call = fake_gh.calls[-1]
        assert edit_call[2] == "99"
