from __future__ import annotations

"""
Live metrics dashboard for ArXivRAG.

Reads the agent-service analytics endpoints and renders them visually:
    GET /analytics/usage  -> request metrics + system (CPU/RAM) + GPU
    GET /analytics/corpus -> papers indexed/summarized + shared datasets/baselines

Run (with the API already running on port 8000):
    cd agent-service
    streamlit run metrics_dashboard.py
"""

import requests
import streamlit as st

st.set_page_config(page_title="ArXivRAG Metrics", layout="wide")
st.title("ArXivRAG - Live Metrics Dashboard")

backend_url = st.sidebar.text_input("Backend URL", value="http://localhost:8000")
if st.sidebar.button("Refresh now", type="primary"):
    st.rerun()
st.sidebar.caption("Click Refresh to pull the latest snapshot.")


def _fetch(path: str) -> dict | None:
    try:
        response = requests.get(f"{backend_url}{path}", timeout=15)
        response.raise_for_status()
        return response.json()
    except requests.RequestException as exc:
        st.error(f"Failed to fetch {path}: {exc}")
        return None


def _ratio(value: float, total: float) -> float:
    if total <= 0:
        return 0.0
    return max(0.0, min(value / total, 1.0))


usage = _fetch("/analytics/usage")
if usage is None:
    st.stop()
corpus = _fetch("/analytics/corpus")

requests_block = usage.get("requests", {})
system = usage.get("system", {})
gpu = usage.get("gpu", {})
cache = requests_block.get("summary_cache", {})

k1, k2, k3, k4 = st.columns(4)
k1.metric("Total requests", requests_block.get("total_requests", 0))
k2.metric("Errors", requests_block.get("total_errors", 0))
k3.metric("Summary cache hit rate", f"{cache.get('hit_rate', 0) * 100:.0f}%")
if gpu.get("available") and gpu.get("gpus"):
    k4.metric("GPU utilization", f"{gpu['gpus'][0].get('utilization_percent', 0):.0f}%")
else:
    k4.metric("GPU utilization", "n/a")

st.divider()
left, right = st.columns(2)

with left:
    st.subheader("GPU")
    if gpu.get("available") and gpu.get("gpus"):
        for card in gpu["gpus"]:
            used = card.get("memory_used_mb", 0)
            total = card.get("memory_total_mb", 0)
            util = card.get("utilization_percent", 0)
            st.markdown(f"**{card.get('name', 'GPU')}**")
            st.progress(_ratio(used, total), text=f"VRAM {used:.0f} / {total:.0f} MB")
            st.progress(_ratio(util, 100), text=f"Utilization {util:.0f}%")
    else:
        st.info(f"GPU metrics unavailable: {gpu.get('reason', 'unknown')}")

with right:
    st.subheader("System (host)")
    if system.get("available"):
        st.progress(
            _ratio(system.get("ram_percent", 0), 100),
            text=f"RAM {system.get('ram_used_mb', 0)} / {system.get('ram_total_mb', 0)} MB "
            f"({system.get('ram_percent', 0):.0f}%)",
        )
        st.progress(
            _ratio(system.get("cpu_percent", 0), 100),
            text=f"CPU {system.get('cpu_percent', 0):.0f}%",
        )
        st.caption(f"Server process memory (RSS): {system.get('process_rss_mb', 0)} MB")
    else:
        st.info(f"System metrics unavailable: {system.get('reason', 'unknown')}")

st.divider()

st.subheader("Requests by endpoint")
endpoints = requests_block.get("endpoints", {})
if endpoints:
    rows = [
        {
            "endpoint": path,
            "requests": vals.get("requests", 0),
            "errors": vals.get("errors", 0),
            "p50 ms": vals.get("latency_ms_p50", 0),
            "p95 ms": vals.get("latency_ms_p95", 0),
        }
        for path, vals in sorted(endpoints.items())
    ]
    st.dataframe(rows, use_container_width=True, hide_index=True)
else:
    st.caption("No requests recorded yet.")
st.caption(
    f"Cache hits {cache.get('hits', 0)} / misses {cache.get('misses', 0)} "
    f"| metrics since {requests_block.get('started_at', 'n/a')}"
)

if corpus is not None:
    st.divider()
    st.subheader("Corpus")
    c1, c2 = st.columns(2)
    c1.metric("Papers indexed", corpus.get("paper_count", 0))
    c2.metric("Papers summarized", corpus.get("papers_with_summary", 0))

    shared_datasets = corpus.get("shared_datasets", [])
    if shared_datasets:
        st.markdown("**Datasets shared across papers**")
        st.dataframe(
            [
                {"dataset": item.get("name"), "papers": ", ".join(item.get("arxiv_ids", []))}
                for item in shared_datasets
            ],
            use_container_width=True,
            hide_index=True,
        )

    shared_baselines = corpus.get("shared_baselines", [])
    if shared_baselines:
        st.markdown("**Baselines shared across papers**")
        st.dataframe(
            [
                {"baseline": item.get("name"), "papers": ", ".join(item.get("arxiv_ids", []))}
                for item in shared_baselines
            ],
            use_container_width=True,
            hide_index=True,
        )
