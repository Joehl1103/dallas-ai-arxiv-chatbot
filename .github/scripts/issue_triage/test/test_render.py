"""Unit tests for render.py — the pure findings-to-markdown renderer.

render_report(findings) takes the structured output that judge.py produces
(a dict of category -> list of finding dicts, plus a top-level llm_skipped
flag) and turns it into the markdown body that publish.py posts. No I/O
happens in render.py, so these tests just check string output.
"""

from render import REPORT_MARKER, render_report


def build_minimal_findings(**overrides):
    """Helper: build an empty findings dict with all five categories present.

    Individual tests override just the category (or llm_skipped) they care
    about, so each test stays focused on one behavior.
    """
    findings = {
        "overlapping": [],
        "already_done": [],
        "merged_pr_open": [],
        "placeholder": [],
        "low_activity": [],
        "llm_skipped": False,
    }
    findings.update(overrides)
    return findings


class TestReportStructure:
    """Checks that apply to the report shell regardless of category contents."""

    def test_report_always_embeds_the_hidden_marker(self):
        findings = build_minimal_findings()
        body = render_report(findings)
        assert REPORT_MARKER in body

    def test_category_headings_appear_in_priority_order(self):
        """The spec fixes an exact headline order: overlap, already-done,
        merged-PR-open, placeholder, low-activity. Assert the order by
        comparing the index each heading is found at.
        """
        findings = build_minimal_findings(
            overlapping=[
                {
                    "issues": [12, 15],
                    "rationale": "Both describe the same source-display work.",
                    "evidence": "quoted overlap text",
                    "gh_command": "gh issue close 15 --comment 'dup of #12'",
                }
            ],
            already_done=[
                {
                    "issue": 20,
                    "rationale": "Feature already shipped.",
                    "evidence": "commit abc1234",
                    "gh_command": "gh issue close 20",
                }
            ],
            merged_pr_open=[
                {
                    "issue": 30,
                    "pr": 31,
                    "rationale": "Linked PR #31 merged, issue still open.",
                    "evidence": "PR #31 merged",
                    "gh_command": "gh issue close 30",
                }
            ],
            placeholder=[
                {
                    "issue": 40,
                    "rationale": "Empty body, no labels.",
                    "evidence": "body is empty",
                    "gh_command": "gh issue edit 40 --add-label needs-triage",
                }
            ],
            low_activity=[
                {
                    "issue": 50,
                    "rationale": "No activity in 90 days.",
                    "evidence": "updatedAt 2026-04-01",
                    "gh_command": "gh issue view 50",
                }
            ],
        )
        body = render_report(findings)

        overlap_index = body.index("Overlapping")
        already_done_index = body.index("Likely already done")
        merged_pr_index = body.index("Merged-PR-but-open")
        placeholder_index = body.index("Placeholder")
        low_activity_index = body.index("Low activity")

        assert overlap_index < already_done_index
        assert already_done_index < merged_pr_index
        assert merged_pr_index < placeholder_index
        assert placeholder_index < low_activity_index

    def test_empty_category_still_renders_a_heading(self):
        """Even with zero findings, every category heading should appear so
        the report has a stable, predictable structure run to run.
        """
        findings = build_minimal_findings()
        body = render_report(findings)
        assert "Overlapping" in body
        assert "Likely already done" in body
        assert "Merged-PR-but-open" in body
        assert "Placeholder" in body
        assert "Low activity" in body

    def test_llm_skipped_note_appears_when_true(self):
        findings = build_minimal_findings(llm_skipped=True)
        body = render_report(findings)
        assert "LLM" in body
        assert "skipped" in body.lower()

    def test_llm_skipped_note_absent_when_false(self):
        findings = build_minimal_findings(llm_skipped=False)
        body = render_report(findings)
        assert "skipped" not in body.lower()


class TestFindingContent:
    """Each rendered finding must carry an issue link, rationale, evidence,
    and a copy-pasteable gh command, per the design spec's output contract.
    """

    def test_already_done_finding_includes_all_required_fields(self):
        findings = build_minimal_findings(
            already_done=[
                {
                    "issue": 20,
                    "rationale": "The chat UI already renders sources.",
                    "evidence": "app-frontend/src/components/chat-page/sources.tsx:14",
                    "gh_command": "gh issue close 20 --comment 'already shipped'",
                }
            ]
        )
        body = render_report(findings)

        assert "#20" in body
        assert "The chat UI already renders sources." in body
        assert "app-frontend/src/components/chat-page/sources.tsx:14" in body
        assert "gh issue close 20 --comment 'already shipped'" in body

    def test_overlapping_finding_lists_all_clustered_issue_numbers(self):
        findings = build_minimal_findings(
            overlapping=[
                {
                    "issues": [12, 15, 18],
                    "rationale": "All three describe source-display work.",
                    "evidence": "titles and bodies overlap substantially",
                    "gh_command": "gh issue close 15 18 --comment 'dup of #12'",
                }
            ]
        )
        body = render_report(findings)

        assert "#12" in body
        assert "#15" in body
        assert "#18" in body

    def test_merged_pr_open_finding_references_both_issue_and_pr(self):
        findings = build_minimal_findings(
            merged_pr_open=[
                {
                    "issue": 30,
                    "pr": 31,
                    "rationale": "Linked PR merged but issue not closed.",
                    "evidence": "PR #31 merged 2026-06-01",
                    "gh_command": "gh issue close 30",
                }
            ]
        )
        body = render_report(findings)

        assert "#30" in body
        assert "#31" in body

    def test_gh_command_is_rendered_in_a_code_block_for_copy_paste(self):
        findings = build_minimal_findings(
            placeholder=[
                {
                    "issue": 40,
                    "rationale": "No body, no labels.",
                    "evidence": "body is empty",
                    "gh_command": "gh issue edit 40 --add-label needs-triage",
                }
            ]
        )
        body = render_report(findings)
        assert "```" in body
