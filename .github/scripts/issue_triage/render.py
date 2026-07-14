"""Render triage findings into the markdown body of the report issue.

render_report(findings) is a pure function: findings in, markdown string
out. No I/O happens here — publish.py is the only module that talks to
GitHub, and it just posts whatever string this module produces.

Expected shape of `findings` (see judge.py for how it is built):

    {
        "overlapping": [
            {"issues": [12, 15], "rationale": str, "evidence": str, "gh_command": str},
            ...
        ],
        "already_done": [
            {"issue": 20, "rationale": str, "evidence": str, "gh_command": str},
            ...
        ],
        "merged_pr_open": [
            {"issue": 30, "pr": 31, "rationale": str, "evidence": str, "gh_command": str},
            ...
        ],
        "placeholder": [
            {"issue": 40, "rationale": str, "evidence": str, "gh_command": str},
            ...
        ],
        "low_activity": [
            {"issue": 50, "rationale": str, "evidence": str, "gh_command": str},
            ...
        ],
        "llm_skipped": bool,
    }
"""

# Hidden HTML comment embedded in every report body. publish.py searches
# for this exact string via `gh issue list --search` to find the existing
# report issue, and gather.py uses it to exclude the report issue from its
# own analysis so the agent never triages itself.
REPORT_MARKER = "<!-- issue-triage-report -->"

# Category definitions in the exact headline-priority order required by
# the design spec. Each entry is (findings_key, heading_text).
CATEGORY_ORDER = [
    ("overlapping", "🔀 Overlapping / duplicate"),
    ("already_done", "✅ Likely already done"),
    ("merged_pr_open", "🔗 Merged-PR-but-open"),
    ("placeholder", "🏷️ Placeholder / unstructured"),
    ("low_activity", "🕸️ Low activity"),
]


def render_report(findings):
    """Turn a findings dict into the full markdown body of the report issue.

    Builds the report as a list of markdown lines (one string per line),
    then joins them at the end. Working with a list of lines instead of
    concatenating strings keeps each section's rendering logic easy to
    follow line by line.
    """
    report_lines = []

    report_lines.append("# 🧹 Issue Triage Report")
    report_lines.append("")
    report_lines.append(
        "Automated suggestions only. Nothing here has been changed for "
        "you — review each finding and run the suggested `gh` command "
        "yourself if you agree."
    )
    report_lines.append("")

    llm_was_skipped = findings.get("llm_skipped", False)
    if llm_was_skipped:
        report_lines.append(
            "> **Note:** the LLM judging step was skipped this run "
            "(the Nous API call failed or returned unusable output). "
            "The findings below are deterministic-only."
        )
        report_lines.append("")

    for findings_key, heading_text in CATEGORY_ORDER:
        category_findings = findings.get(findings_key, [])
        category_section = render_category_section(
            findings_key, heading_text, category_findings
        )
        report_lines.append(category_section)

    report_lines.append(REPORT_MARKER)

    report_body = "\n".join(report_lines)
    return report_body


def render_category_section(findings_key, heading_text, category_findings):
    """Render one category's heading plus its list of findings (or a
    "nothing to report" line when the category is empty).

    Returns a single string (may contain embedded newlines) so the caller
    can just append it to the line list.
    """
    section_lines = []
    section_lines.append("## " + heading_text)
    section_lines.append("")

    if len(category_findings) == 0:
        section_lines.append("_Nothing to report._")
        section_lines.append("")
        return "\n".join(section_lines)

    for finding in category_findings:
        finding_block = render_finding(findings_key, finding)
        section_lines.append(finding_block)

    return "\n".join(section_lines)


def render_finding(findings_key, finding):
    """Render a single finding as a markdown bullet block.

    The heading line differs by category (overlap clusters list several
    issue numbers, merged-PR-open references both an issue and a PR,
    everything else references one issue), but the body — rationale,
    evidence, gh command — is the same shape across all categories.
    """
    if findings_key == "overlapping":
        issue_links = format_issue_links(finding["issues"])
        title_line = "### " + issue_links
    elif findings_key == "merged_pr_open":
        issue_link = format_issue_link(finding["issue"])
        pr_link = "#" + str(finding["pr"])
        title_line = "### " + issue_link + " (PR " + pr_link + ")"
    else:
        issue_link = format_issue_link(finding["issue"])
        title_line = "### " + issue_link

    finding_lines = []
    finding_lines.append(title_line)
    finding_lines.append("")
    finding_lines.append("**Rationale:** " + finding["rationale"])
    finding_lines.append("")
    finding_lines.append("**Evidence:** " + finding["evidence"])
    finding_lines.append("")
    finding_lines.append("**Suggested command:**")
    finding_lines.append("```")
    finding_lines.append(finding["gh_command"])
    finding_lines.append("```")
    finding_lines.append("")

    return "\n".join(finding_lines)


def format_issue_link(issue_number):
    """Return a single '#<n>' reference for one issue number."""
    return "#" + str(issue_number)


def format_issue_links(issue_numbers):
    """Return a space-separated '#<n> #<m> ...' reference for several issue
    numbers, used when rendering an overlap cluster.
    """
    links = []
    for issue_number in issue_numbers:
        links.append(format_issue_link(issue_number))
    return " ".join(links)


def main():
    """Entry point: read judge.py's findings.json and write report.md for
    publish.py to post.
    """
    import json

    with open("findings.json") as findings_file:
        findings = json.load(findings_file)

    report_body = render_report(findings)

    with open("report.md", "w") as report_file:
        report_file.write(report_body)


if __name__ == "__main__":
    main()
