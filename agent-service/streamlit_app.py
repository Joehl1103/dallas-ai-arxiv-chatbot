from __future__ import annotations

import csv
from datetime import datetime
import json
from pathlib import Path

import requests
import streamlit as st

DEFAULT_ARXIV_IDS = [
    "2004.04906",
    "2002.08909",
    "2005.11401",
    "2007.01282",
    "2310.11511",
]
AGENT_SERVICE_ROOT = Path(__file__).resolve().parent
EVAL_SHEET_PATH = AGENT_SERVICE_ROOT / "eval_data" / "dpr_ab_evaluation_sheet.csv"
GOLD_HINTS_PATH = AGENT_SERVICE_ROOT / "eval_data" / "dpr_gold_hints.csv"

st.set_page_config(page_title="ArXivRAG Tester", layout="wide")
st.title("ArXivRAG Ingest + Ask Tester")
st.caption(
    "Ingest papers, view terse summary cards, ask questions with citations, and run benchmarks."
)

backend_url = st.sidebar.text_input("Backend URL", value="http://localhost:8000")
st.sidebar.markdown("Run API first: `uvicorn app.main:app --reload --port 8000`")
ingest_endpoint = "/ingest"
ask_endpoint = "/ask"
summary_endpoint = "/summary"
st.sidebar.caption(
    f"Endpoints: {ingest_endpoint}, {summary_endpoint}, {ask_endpoint}"
)

METHOD_CODE = "A"


def _load_eval_sheet(path: Path) -> tuple[list[dict[str, str]], list[str]]:
    if not path.exists():
        raise FileNotFoundError(f"Evaluation sheet not found: {path}")
    with path.open("r", newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        rows = list(reader)
        fieldnames = reader.fieldnames or []
    return rows, fieldnames


def _save_eval_sheet(path: Path, rows: list[dict[str, str]], fieldnames: list[str]) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def _load_questions_for_method(rows: list[dict[str, str]], method_code: str) -> list[dict[str, str]]:
    return [row for row in rows if row.get("method", "").strip().upper() == method_code]


def _load_question_map(rows: list[dict[str, str]]) -> dict[str, str]:
    question_map: dict[str, str] = {}
    for row in rows:
        qid = (row.get("qid") or "").strip()
        question = (row.get("question") or "").strip()
        if qid and question and qid not in question_map:
            question_map[qid] = question
    return question_map


def _load_gold_hints(path: Path) -> dict[str, dict[str, str]]:
    if not path.exists():
        return {}
    with path.open("r", newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        hints: dict[str, dict[str, str]] = {}
        for row in reader:
            qid = (row.get("qid") or "").strip()
            if qid:
                hints[qid] = row
    return hints


def _format_citations(sources: list[dict]) -> str:
    formatted = []
    for source in sources:
        n = source.get("n", "?")
        section = source.get("section", "")
        score = source.get("score", 0.0)
        try:
            score_str = f"{float(score):.3f}"
        except (TypeError, ValueError):
            score_str = str(score)
        formatted.append(f"[{n}] {section} (score={score_str})")
    return "; ".join(formatted)


def _render_sources(sources: list[dict]) -> None:
    st.markdown(f"**Sources ({len(sources)})**")
    for source in sources:
        title = source.get("title", "")
        section = source.get("section", "")
        score = source.get("score", 0.0)
        try:
            score_str = f"{float(score):.3f}"
        except (TypeError, ValueError):
            score_str = str(score)
        label = f"[{source.get('n', '?')}] {title} | {section} | score={score_str}"
        with st.expander(label):
            st.write(source.get("text", ""))


SUMMARY_FIELD_LABELS: dict[str, str] = {
    "datasets_used": "Datasets used",
    "baselines_compared": "Baselines compared",
    "main_result": "Main result",
    "method_summary": "Method",
    "limitations": "Limitations",
}

SUMMARY_FIELD_HINTS: dict[str, str] = {
    "datasets_used": "Benchmarks and training corpora cited in the paper.",
    "baselines_compared": "Prior systems the paper compares against.",
    "main_result": "Headline metric with dataset name and baseline comparison — not a bare number.",
    "method_summary": "What the paper proposes (architecture + training), not why it beats baselines.",
    "limitations": "Limitations the authors acknowledge in the paper.",
}

LIST_FIELDS = {"datasets_used", "baselines_compared"}


def _split_list_field(value: str) -> list[str]:
    return [part.strip() for part in value.split(",") if part.strip()]


def _metric_badge(label: str) -> str:
    normalized = label.lower()
    if normalized == "high":
        return "🟢 high"
    if normalized == "medium":
        return "🟡 medium"
    return "🔴 low"


def _render_leaderboard(compare_result: dict) -> None:
    st.markdown("### App Leaderboard")
    st.caption("Average feedback values are displayed in a range from 0 (worst) to 1 (best).")

    rows = []
    for method in compare_result.get("methods", []):
        total_tokens = method.get("total_tokens", 0)
        token_display = f"{total_tokens / 1000:.2f}k" if total_tokens >= 1000 else str(total_tokens)
        rows.append(
            {
                "Engine": method.get("method_label"),
                "Method": method.get("method"),
                "Records": method.get("records"),
                "Avg Latency (s)": method.get("avg_latency_sec"),
                "Total Tokens": token_display,
                "Total Cost (USD)": f"${method.get('total_cost_usd', 0):.2f}",
                "Groundedness": f"{method.get('groundedness')} {_metric_badge(method.get('groundedness_label', 'low'))}",
                "Context Relevance": f"{method.get('context_relevance')} {_metric_badge(method.get('context_relevance_label', 'low'))}",
                "Answer Relevance": f"{method.get('answer_relevance')} {_metric_badge(method.get('answer_relevance_label', 'low'))}",
            }
        )
    if rows:
        st.dataframe(rows, use_container_width=True, hide_index=True)

    with st.expander("Per-question detail"):
        st.dataframe(compare_result.get("records", []), use_container_width=True, hide_index=True)


def _render_summary_card(summary: dict) -> None:
    """Render the 5-field terse summary as a frontend-style card."""
    fields = summary.get("fields") or {}
    cached = summary.get("cached", False)
    title = summary.get("title") or "Untitled paper"
    arxiv_id = summary.get("arxiv_id", "")

    with st.container(border=True):
        header_left, header_right = st.columns([4, 1])
        with header_left:
            st.markdown(f"### {title}")
            st.caption(f"arXiv:{arxiv_id}")
        with header_right:
            if cached:
                st.success("Cached")
            else:
                st.info("Fresh")

        for field_key, label in SUMMARY_FIELD_LABELS.items():
            value = (fields.get(field_key) or "Not found").strip()
            st.markdown(f"**{label}**")
            hint = SUMMARY_FIELD_HINTS.get(field_key)
            if hint:
                st.caption(hint)
            if field_key in LIST_FIELDS and value.lower() != "not found":
                items = _split_list_field(value)
                if items:
                    st.markdown(" · ".join(f"`{item}`" for item in items))
                else:
                    st.markdown("_Not found_")
            elif value.lower() == "not found":
                st.markdown(":orange[Not found]")
            else:
                st.markdown(value)

        with st.expander("View source chunks used for this summary"):
            _render_sources(summary.get("sources", []))

left, right = st.columns(2)

with left:
    st.subheader("1) Ingest papers")
    arxiv_ids_text = st.text_area(
        "arXiv IDs (comma or newline separated)",
        value=", ".join(DEFAULT_ARXIV_IDS),
        height=120,
    )
    if st.button("Ingest IDs", type="primary"):
        tokens = [part.strip() for part in arxiv_ids_text.replace("\n", ",").split(",")]
        arxiv_ids = [item for item in tokens if item]
        payload: dict[str, list[str]] = {}
        if arxiv_ids:
            payload["arxiv_ids"] = arxiv_ids
        try:
            response = requests.post(f"{backend_url}{ingest_endpoint}", json=payload, timeout=600)
            response.raise_for_status()
            st.success("Ingestion completed.")
            st.json(response.json())
        except requests.RequestException as exc:
            st.error(f"Ingest failed: {exc}")

with right:
    st.subheader("2) Ask questions")
    query = st.text_area(
        "Question",
        value="What problem does the DPR paper solve?",
        height=100,
    )
    k = st.slider("Top-k chunks", min_value=1, max_value=20, value=5, step=1)
    arxiv_id_filter = st.text_input(
        "Optional arXiv ID filter (recommended for single-paper testing)",
        value="2004.04906",
    ).strip()

    if st.button("Ask"):
        if not query.strip():
            st.warning("Enter a question first.")
        else:
            payload = {"query": query.strip(), "k": k}
            if arxiv_id_filter:
                payload["arxiv_id"] = arxiv_id_filter
            try:
                response = requests.post(f"{backend_url}{ask_endpoint}", json=payload, timeout=300)
                response.raise_for_status()
                result = response.json()
                st.markdown("### Answer")
                st.write(result.get("answer", ""))

                sources = result.get("sources", [])
                st.markdown(f"### Sources ({len(sources)})")
                for source in sources:
                    label = (
                        f"[{source.get('n')}] {source.get('title')} | "
                        f"{source.get('section')} | score={source.get('score'):.3f}"
                    )
                    with st.expander(label):
                        st.code(json.dumps(source, indent=2), language="json")
                        st.write(source.get("text", ""))
            except requests.RequestException as exc:
                st.error(f"Ask failed: {exc}")

    st.markdown("---")
    st.subheader("3) Auto-run Q1-Q10 benchmark")
    st.caption(f"Updates `{EVAL_SHEET_PATH}` for method {METHOD_CODE}.")
    if st.button("Run Q1-Q10 and update evaluation sheet"):
        try:
            rows, fieldnames = _load_eval_sheet(EVAL_SHEET_PATH)
            method_code = METHOD_CODE
            question_rows = _load_questions_for_method(rows, method_code)
            if not question_rows:
                st.error(f"No rows found for method {method_code} in evaluation sheet.")
            else:
                progress = st.progress(0.0)
                run_stamp = datetime.now().isoformat(timespec="seconds")
                total = len(question_rows)
                for idx, qrow in enumerate(question_rows, start=1):
                    question = (qrow.get("question") or "").strip()
                    if not question:
                        qrow["notes"] = "Skipped: empty question."
                        progress.progress(idx / total)
                        continue
                    payload = {"query": question, "k": k}
                    if arxiv_id_filter:
                        payload["arxiv_id"] = arxiv_id_filter
                    try:
                        response = requests.post(
                            f"{backend_url}{ask_endpoint}",
                            json=payload,
                            timeout=300,
                        )
                        response.raise_for_status()
                        result = response.json()
                        qrow["answer_summary"] = (result.get("answer", "") or "")[:2000]
                        qrow["citations"] = _format_citations(result.get("sources", []))
                        qrow["notes"] = f"Auto-run {run_stamp}"
                        # Keep scoring blank for manual review/scoring.
                        qrow["correctness_0_2"] = ""
                        qrow["grounding_0_2"] = ""
                        qrow["completeness_0_2"] = ""
                        qrow["total_0_6"] = ""
                    except requests.RequestException as exc:
                        qrow["notes"] = f"Auto-run error {run_stamp}: {exc}"
                    progress.progress(idx / total)

                _save_eval_sheet(EVAL_SHEET_PATH, rows, fieldnames)
                st.success(
                    f"Benchmark run complete. Updated {len(question_rows)} rows for method {method_code}."
                )
        except Exception as exc:  # noqa: BLE001
            st.error(f"Benchmark run failed: {exc}")

st.markdown("---")
st.subheader("3) Paper summary card")
st.caption(
    "Preview the terse 5-field summary your frontend will show. First load is slow (~1 min); "
    "repeat loads are instant from the summary store."
)

summary_col1, summary_col2, summary_col3 = st.columns([2, 1, 1])
with summary_col1:
    summary_arxiv_id = st.text_input(
        "arXiv ID for summary",
        value="2004.04906",
        key="summary_arxiv_id",
    ).strip()
with summary_col2:
    summary_k = st.number_input(
        "Chunks per field (k)",
        min_value=1,
        max_value=20,
        value=4,
        step=1,
        key="summary_k",
    )
with summary_col3:
    force_refresh_summary = st.checkbox("Force refresh", value=False)

summary_btn_col1, summary_btn_col2 = st.columns(2)
load_summary = summary_btn_col1.button("Load summary card", type="primary")
refresh_summary = summary_btn_col2.button("Recompute summary")

if load_summary or refresh_summary:
    if not summary_arxiv_id:
        st.warning("Enter an arXiv ID first.")
    else:
        payload = {
            "arxiv_id": summary_arxiv_id,
            "k": int(summary_k),
            "force_refresh": force_refresh_summary or refresh_summary,
        }
        with st.spinner("Generating summary (first run can take ~1 minute)..."):
            try:
                response = requests.post(
                    f"{backend_url}{summary_endpoint}",
                    json=payload,
                    timeout=600,
                )
                if response.status_code == 404:
                    st.error(
                        f"Paper {summary_arxiv_id} is not indexed yet. "
                        "Ingest it in section 1 first."
                    )
                else:
                    response.raise_for_status()
                    st.session_state["last_summary"] = response.json()
            except requests.RequestException as exc:
                st.error(f"Summary failed: {exc}")

if "last_summary" in st.session_state:
    _render_summary_card(st.session_state["last_summary"])

st.markdown("---")
st.subheader("4) One-question visual run (beginner-friendly)")
st.caption("Pick a question, see the expected-answer hints, then run it through Method A.")

try:
    eval_rows, _eval_fields = _load_eval_sheet(EVAL_SHEET_PATH)
    question_map = _load_question_map(eval_rows)
except Exception as exc:  # noqa: BLE001
    question_map = {}
    st.error(f"Could not load evaluation questions: {exc}")

if question_map:
    qid_options = sorted(question_map.keys())
    selected_qid = st.selectbox("Select question ID", qid_options, index=0)
    selected_question = question_map[selected_qid]
    st.markdown(f"**Question ({selected_qid})**: {selected_question}")

    gold_hints = _load_gold_hints(GOLD_HINTS_PATH)
    hint_row = gold_hints.get(selected_qid)
    if hint_row:
        st.info(
            f"Expected core facts: {hint_row.get('expected_core_facts', '')}\n\n"
            f"Evidence hints: {hint_row.get('evidence_hints', '')}\n\n"
            f"Reject if: {hint_row.get('reject_if', '')}"
        )

    if st.button("Run this question"):
        payload = {"query": selected_question, "k": k}
        if arxiv_id_filter:
            payload["arxiv_id"] = arxiv_id_filter

        try:
            resp = requests.post(f"{backend_url}/ask", json=payload, timeout=300)
            resp.raise_for_status()
            result = resp.json()
            st.markdown("### Answer")
            st.write(result.get("answer", ""))
            _render_sources(result.get("sources", []))
        except requests.RequestException as exc:
            st.error(f"Ask failed: {exc}")
else:
    st.warning("No questions found in evaluation sheet.")

st.markdown("---")
st.subheader("5) Method A vs B — RAG evaluation leaderboard")
st.caption(
    "Compare Naive RAG (Method A) vs Sentence-window retrieval (Method B) using "
    "LLM-as-judge metrics: groundedness, context relevance, answer relevance."
)

ab_col1, ab_col2, ab_col3 = st.columns(3)
with ab_col1:
    compare_arxiv_id = st.text_input("arXiv ID for comparison", value="2004.04906", key="compare_arxiv")
with ab_col2:
    compare_k = st.slider("Top-k", min_value=1, max_value=20, value=5, key="compare_k")
with ab_col3:
    compare_max_q = st.slider("Max questions", min_value=1, max_value=10, value=3, key="compare_max_q")

ingest_b_col, run_compare_col = st.columns(2)
if ingest_b_col.button("Ingest Method B (sentence-window)"):
    payload = {"arxiv_ids": [compare_arxiv_id.strip()], "force": False}
    try:
        resp = requests.post(f"{backend_url}/ingest/sentence-window", json=payload, timeout=600)
        resp.raise_for_status()
        st.success("Method B ingestion completed.")
        st.json(resp.json())
    except requests.RequestException as exc:
        st.error(f"Method B ingest failed: {exc}")

if run_compare_col.button("Run A/B comparison", type="primary"):
    payload = {
        "arxiv_id": compare_arxiv_id.strip(),
        "k": compare_k,
        "max_questions": compare_max_q,
        "cost_per_1k_tokens_usd": 0.0,
    }
    with st.spinner(
        "Running comparison — this calls the LLM for each answer and judge metric "
        "(several minutes for 10 questions)..."
    ):
        try:
            resp = requests.post(f"{backend_url}/evaluate/compare", json=payload, timeout=3600)
            resp.raise_for_status()
            st.session_state["compare_result"] = resp.json()
        except requests.RequestException as exc:
            st.error(f"Comparison failed: {exc}")

if "compare_result" in st.session_state:
    _render_leaderboard(st.session_state["compare_result"])
