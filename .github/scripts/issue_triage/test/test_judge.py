"""Unit tests for judge.py — the Nous API call is always faked here, so
these tests run fully offline with no real NOUS_API_KEY.

judge_bundle() takes an injected call_nous_api_fn parameter specifically so
tests never need to monkeypatch the `requests` library or hit the network.
"""

import json
import os

import pytest

from judge import deterministic_findings_only, judge_bundle

FIXTURE_PATH = os.path.join(os.path.dirname(__file__), "fixtures", "bundle.json")


def load_fixture_bundle():
    """Load the checked-in sample bundle.json fixture."""
    with open(FIXTURE_PATH) as fixture_file:
        return json.load(fixture_file)


def fake_nous_success(overlapping=None, already_done=None):
    """Build a fake call_nous_api_fn that returns a well-formed
    OpenAI-shaped response with the given findings, without touching the
    network.
    """
    if overlapping is None:
        overlapping = []
    if already_done is None:
        already_done = []

    findings_json_text = json.dumps(
        {"overlapping": overlapping, "already_done": already_done}
    )

    def fake_call(bundle, api_key):
        return {"choices": [{"message": {"content": findings_json_text}}]}

    return fake_call


def fake_nous_network_error(bundle, api_key):
    """A fake call_nous_api_fn that always raises, simulating a network
    failure or non-200 response.
    """
    raise ConnectionError("simulated network failure")


def fake_nous_unparseable_json(bundle, api_key):
    """A fake call_nous_api_fn that returns a response whose message
    content is not valid JSON, simulating a malformed LLM reply.
    """
    return {"choices": [{"message": {"content": "not json at all"}}]}


class TestDeterministicFindingsOnly:
    """deterministic_findings_only(bundle) derives findings purely from the
    flags already present in the bundle — no network involved at all.
    """

    def test_flags_llm_skipped_true(self):
        bundle = load_fixture_bundle()
        findings = deterministic_findings_only(bundle)
        assert findings["llm_skipped"] is True

    def test_overlapping_and_already_done_are_always_empty(self):
        # These two categories require LLM judgment, so the
        # deterministic-only path can never populate them.
        bundle = load_fixture_bundle()
        findings = deterministic_findings_only(bundle)
        assert findings["overlapping"] == []
        assert findings["already_done"] == []

    def test_merged_pr_open_finding_derived_from_flags(self):
        bundle = load_fixture_bundle()
        findings = deterministic_findings_only(bundle)
        merged_pr_issue_numbers = [f["issue"] for f in findings["merged_pr_open"]]
        assert 30 in merged_pr_issue_numbers

    def test_placeholder_finding_derived_from_flags(self):
        bundle = load_fixture_bundle()
        findings = deterministic_findings_only(bundle)
        placeholder_issue_numbers = [f["issue"] for f in findings["placeholder"]]
        assert 40 in placeholder_issue_numbers
        assert 50 in placeholder_issue_numbers

    def test_low_activity_finding_derived_from_stale_days(self):
        # Fixture issue #50 has stale_days=194, well past the 90-day
        # threshold used by deterministic_findings_only.
        bundle = load_fixture_bundle()
        findings = deterministic_findings_only(bundle)
        low_activity_issue_numbers = [f["issue"] for f in findings["low_activity"]]
        assert 50 in low_activity_issue_numbers


class TestJudgeBundleSuccess:
    """judge_bundle() with a fake Nous call that succeeds should merge the
    LLM's overlapping/already_done findings into the deterministic base.
    """

    def test_llm_skipped_false_on_success(self):
        bundle = load_fixture_bundle()
        fake_call = fake_nous_success()
        findings = judge_bundle(bundle, api_key="fake-key", call_nous_api_fn=fake_call)
        assert findings["llm_skipped"] is False

    def test_overlapping_findings_come_from_the_llm(self):
        bundle = load_fixture_bundle()
        fake_call = fake_nous_success(
            overlapping=[
                {
                    "issues": [12, 15],
                    "rationale": "Both describe showing source citations in the chat UI.",
                    "evidence": "issue #12 and #15 both describe rendering sources under chat answers",
                }
            ]
        )
        findings = judge_bundle(bundle, api_key="fake-key", call_nous_api_fn=fake_call)

        assert len(findings["overlapping"]) == 1
        assert findings["overlapping"][0]["issues"] == [12, 15]
        # gh_command must be synthesized even though the LLM did not
        # provide one directly.
        assert "gh issue close" in findings["overlapping"][0]["gh_command"]

    def test_already_done_findings_come_from_the_llm(self):
        bundle = load_fixture_bundle()
        fake_call = fake_nous_success(
            already_done=[
                {
                    "issue": 20,
                    "rationale": "Dark mode toggle already shipped.",
                    "evidence": "commit 1e1e002f adds the dark/light mode toggle",
                }
            ]
        )
        findings = judge_bundle(bundle, api_key="fake-key", call_nous_api_fn=fake_call)

        assert len(findings["already_done"]) == 1
        assert findings["already_done"][0]["issue"] == 20
        assert "gh issue close 20" in findings["already_done"][0]["gh_command"]

    def test_deterministic_findings_still_present_alongside_llm_findings(self):
        # The merge should not drop the deterministic categories.
        bundle = load_fixture_bundle()
        fake_call = fake_nous_success()
        findings = judge_bundle(bundle, api_key="fake-key", call_nous_api_fn=fake_call)
        merged_pr_issue_numbers = [f["issue"] for f in findings["merged_pr_open"]]
        assert 30 in merged_pr_issue_numbers


class TestJudgeBundleFailure:
    """judge_bundle() must degrade gracefully to deterministic-only
    findings on any Nous failure, never raising out to the caller.
    """

    def test_network_error_falls_back_to_deterministic_only(self):
        bundle = load_fixture_bundle()
        findings = judge_bundle(
            bundle, api_key="fake-key", call_nous_api_fn=fake_nous_network_error
        )
        assert findings["llm_skipped"] is True
        assert findings["overlapping"] == []

    def test_unparseable_json_falls_back_to_deterministic_only(self):
        bundle = load_fixture_bundle()
        findings = judge_bundle(
            bundle, api_key="fake-key", call_nous_api_fn=fake_nous_unparseable_json
        )
        assert findings["llm_skipped"] is True

    def test_fallback_still_includes_deterministic_findings(self):
        # Even on failure, the merged-PR-open / placeholder / low-activity
        # findings should still be present since they never depended on
        # the LLM in the first place.
        bundle = load_fixture_bundle()
        findings = judge_bundle(
            bundle, api_key="fake-key", call_nous_api_fn=fake_nous_network_error
        )
        placeholder_issue_numbers = [f["issue"] for f in findings["placeholder"]]
        assert 40 in placeholder_issue_numbers
