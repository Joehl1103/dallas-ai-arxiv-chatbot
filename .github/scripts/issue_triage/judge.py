"""Judge step: send bundle.json to the Nous API and get back structured
findings, with a deterministic-only fallback if anything goes wrong.

The only network call in the whole pipeline lives here, and it is behind
call_nous_api(), an injectable function — tests always pass in a fake so
they never touch the network or need a real NOUS_API_KEY. On any failure
(network error, non-200 response, unparseable JSON), judge_bundle() falls
back to deterministic_findings_only(), which derives a findings dict
straight from the flags gather.py already computed, and marks
llm_skipped: True so render.py can surface that to the maintainer.
"""

import json
import logging

import requests

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("issue_triage.judge")

# Same OpenAI-compatible Nous Research endpoint and model already used by
# nous-review-fallback.yml, reused here rather than introducing a new
# vendor connection.
NOUS_API_URL = "https://inference-api.nousresearch.com/v1/chat/completions"
NOUS_MODEL = "z-ai/glm-5.2"

# Give the LLM a generous but bounded timeout — triage is a background
# cron job, not a user-facing request, but it should not hang forever.
NOUS_REQUEST_TIMEOUT_SECONDS = 120

SYSTEM_PROMPT = """You are a repository issue-triage assistant. You will \
receive a JSON bundle describing every open GitHub issue in a repository, \
plus a snapshot of recent repo activity (commit subjects and changed file \
paths). Your job is to find:

1. Overlapping/duplicate issues - issues that describe the same or \
   substantially overlapping work.
2. Issues that are already done - the described outcome already appears \
   true based on the repo snapshot (a commit or file suggests the work \
   shipped), even if no PR is linked.

You must respond with ONLY a single JSON object (no prose, no markdown \
fences) matching this exact shape:

{
  "overlapping": [
    {"issues": [12, 15], "rationale": "...", "evidence": "...", "gh_command": "..."}
  ],
  "already_done": [
    {"issue": 20, "rationale": "...", "evidence": "...", "gh_command": "..."}
  ]
}

Every finding must include concrete evidence (a quoted snippet, a commit \
subject, or a file path) - never assert something without pointing at the \
fact that supports it. Only include a finding when you are confident; an \
empty list is a valid and often correct answer."""


def call_nous_api(bundle, api_key):
    """Call the Nous API with the bundle and return the parsed JSON response
    body (a dict), or raise on any HTTP/network failure.

    This function performs the actual network request. It is passed into
    judge_bundle() as a parameter so tests can substitute a fake and never
    hit the network. The API key is never logged.
    """
    headers = {
        "Authorization": "Bearer " + api_key,
        "Content-Type": "application/json",
    }
    payload = {
        "model": NOUS_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": json.dumps(bundle)},
        ],
        "response_format": {"type": "json_object"},
    }

    logger.info("calling Nous API (model=%s)", NOUS_MODEL)
    response = requests.post(
        NOUS_API_URL,
        headers=headers,
        json=payload,
        timeout=NOUS_REQUEST_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    response_body = response.json()
    return response_body


def extract_message_content(response_body):
    """Pull the assistant's message content string out of an OpenAI-shaped
    chat/completions response body.

    Raises KeyError/IndexError if the shape is unexpected, which
    judge_bundle() catches and treats as an LLM failure.
    """
    choices = response_body["choices"]
    first_choice = choices[0]
    message_content = first_choice["message"]["content"]
    return message_content


def parse_llm_findings(message_content):
    """Parse the LLM's JSON string into the "overlapping" / "already_done"
    findings dict. Raises json.JSONDecodeError on unparseable input, which
    judge_bundle() catches and treats as an LLM failure.
    """
    parsed = json.loads(message_content)
    overlapping = parsed.get("overlapping", [])
    already_done = parsed.get("already_done", [])
    return {"overlapping": overlapping, "already_done": already_done}


def deterministic_findings_only(bundle):
    """Build a findings dict using only the pre-computed flags from
    gather.py, with empty overlap/already-done lists since those require
    LLM judgment. Used both as the full fallback path (LLM unavailable)
    and as the deterministic base that LLM findings get merged into.
    """
    merged_pr_open_findings = []
    placeholder_findings = []
    low_activity_findings = []

    # Below this many days of inactivity, an issue is called out in the
    # "low activity" category. Kept here (not in flags.py) because it is a
    # reporting threshold, not a fact about the issue.
    low_activity_threshold_days = 90

    for issue in bundle["issues"]:
        flags = issue["flags"]
        issue_number = issue["number"]

        if flags["merged_pr_open"]:
            merged_pr_open_findings.append(build_merged_pr_open_finding(issue))

        if flags["is_placeholder"]:
            placeholder_findings.append(build_placeholder_finding(issue))

        if flags["stale_days"] >= low_activity_threshold_days:
            low_activity_findings.append(build_low_activity_finding(issue))

    findings = {
        "overlapping": [],
        "already_done": [],
        "merged_pr_open": merged_pr_open_findings,
        "placeholder": placeholder_findings,
        "low_activity": low_activity_findings,
        "llm_skipped": True,
    }
    return findings


def build_merged_pr_open_finding(issue):
    """Render one issue's merged_pr_open flag as a findings-dict entry."""
    merged_pr_number = find_first_merged_pr_number(issue["linked_prs"])
    return {
        "issue": issue["number"],
        "pr": merged_pr_number,
        "rationale": "A linked pull request has already been merged, but this issue is still open.",
        "evidence": "PR #" + str(merged_pr_number) + " is merged",
        "gh_command": "gh issue close " + str(issue["number"]),
    }


def find_first_merged_pr_number(linked_prs):
    """Return the number of the first merged PR in a list of linked PRs."""
    for pr in linked_prs:
        if pr.get("merged") is True:
            return pr.get("number")
    return None


def build_placeholder_finding(issue):
    """Render one issue's is_placeholder flag as a findings-dict entry."""
    return {
        "issue": issue["number"],
        "rationale": "This issue looks unfinished: an empty/short body, a placeholder title, or no labels and no Acceptance Criteria section.",
        "evidence": "title=" + json.dumps(issue["title"]) + " labels=" + json.dumps(issue["labels"]),
        "gh_command": "gh issue edit " + str(issue["number"]) + " --add-label needs-triage",
    }


def build_low_activity_finding(issue):
    """Render one issue's stale_days flag as a findings-dict entry."""
    return {
        "issue": issue["number"],
        "rationale": "No activity in " + str(issue["flags"]["stale_days"]) + " days.",
        "evidence": "updatedAt=" + str(issue["updatedAt"]),
        "gh_command": "gh issue view " + str(issue["number"]),
    }


def merge_llm_findings_into_deterministic(deterministic, llm_findings, bundle):
    """Combine the LLM's overlapping/already_done findings with the
    deterministic-only findings, adding the required rationale/evidence/
    gh_command fields the LLM was not asked to produce for gh_command.
    """
    overlapping_findings = []
    for cluster in llm_findings["overlapping"]:
        overlapping_findings.append(build_overlapping_finding(cluster))

    already_done_findings = []
    for item in llm_findings["already_done"]:
        already_done_findings.append(build_already_done_finding(item))

    merged = {**deterministic}
    merged["overlapping"] = overlapping_findings
    merged["already_done"] = already_done_findings
    merged["llm_skipped"] = False
    return merged


def build_overlapping_finding(cluster):
    """Turn one LLM-reported overlap cluster into a full findings entry,
    filling in a suggested gh command (close all but the lowest-numbered
    issue in the cluster, cross-linking to it).
    """
    issue_numbers = cluster["issues"]
    lowest_issue_number = min(issue_numbers)
    issues_to_close = [n for n in issue_numbers if n != lowest_issue_number]
    issues_to_close_text = " ".join(str(n) for n in issues_to_close)

    gh_command = (
        "gh issue close "
        + issues_to_close_text
        + " --comment 'duplicate of #"
        + str(lowest_issue_number)
        + "'"
    )

    return {
        "issues": issue_numbers,
        "rationale": cluster["rationale"],
        "evidence": cluster["evidence"],
        "gh_command": gh_command,
    }


def build_already_done_finding(item):
    """Turn one LLM-reported already-done finding into a full findings
    entry with a suggested gh close command.
    """
    issue_number = item["issue"]
    return {
        "issue": issue_number,
        "rationale": item["rationale"],
        "evidence": item["evidence"],
        "gh_command": "gh issue close " + str(issue_number) + " --comment 'already done'",
    }


def judge_bundle(bundle, api_key, call_nous_api_fn):
    """Top-level judge step: try the LLM, fall back to deterministic-only
    findings on any failure.

    call_nous_api_fn is injected so tests can substitute a fake that never
    touches the network. Any exception from the network call, the response
    shape, or JSON parsing is caught here and logged (without ever logging
    the API key) — the pipeline must keep running even if Nous is down.
    """
    deterministic = deterministic_findings_only(bundle)

    try:
        response_body = call_nous_api_fn(bundle, api_key)
        message_content = extract_message_content(response_body)
        llm_findings = parse_llm_findings(message_content)
        findings = merge_llm_findings_into_deterministic(deterministic, llm_findings, bundle)
        logger.info("LLM judging succeeded")
        return findings
    except Exception as error:
        logger.warning("LLM judging failed, falling back to deterministic-only: %s", error)
        return deterministic


def main():
    """Entry point: read bundle.json, call the Judge, write findings.json."""
    import os

    with open("bundle.json") as bundle_file:
        bundle = json.load(bundle_file)

    api_key = os.environ.get("NOUS_API_KEY", "")
    if api_key == "":
        logger.warning("NOUS_API_KEY not set, skipping LLM judging")
        findings = deterministic_findings_only(bundle)
    else:
        findings = judge_bundle(bundle, api_key, call_nous_api)

    with open("findings.json", "w") as findings_file:
        json.dump(findings, findings_file, indent=2)

    logger.info("wrote findings.json (llm_skipped=%s)", findings["llm_skipped"])


if __name__ == "__main__":
    main()
