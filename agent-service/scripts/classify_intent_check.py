"""
Gate threshold experiment — compare raw retrieval scores vs gate decisions.

Uses POST /debug/retrieval-score (no LLM, always returns top_score even when
/ask would block the question).

Run (API must be up on port 8000):
    cd backend
    python -m scripts.classify_intent_check
"""
from __future__ import annotations

import requests

# Method B sentence-window collection (same as /ask/sentence-window)
DEBUG_URL = "http://localhost:8000/debug/retrieval-score"
METHOD = "section"
K = 5

# label, question — grouped for easy reading in the output table
QUESTIONS = [
    # Should score high and pass Gate 2
    ("in-corpus ", "How is DPR trained?"),
    ("in-corpus ", "Which QA benchmarks are used for evaluation?"),
    ("in-corpus ", "What does the sim(q,p) function compute?"),
    ("in-corpus ", "What are reflection tokens in Self-RAG?"),
    ("in-corpus ", "What is BM25?"),
    # Should score low or hit Gate 1 — blocked before LLM
    ("nonsense  ", "What is the weather in Dallas today?"),
    ("nonsense  ", "Best pizza places near me"),
    ("nonsense  ", "hi how are you doing"),
    ("nonsense  ", "tell me a joke about cats"),
    # Borderline scores — tune gray_zone_upper using these
    ("boundary  ", "How do transformers work?"),
    ("boundary  ", "Explain attention mechanisms"),
]


def main() -> None:
    # First request also prints active thresholds from the server
    first = True

    for label, question in QUESTIONS:
        resp = requests.post(
            DEBUG_URL,
            json={"query": question, "k": K, "method": METHOD},
            timeout=120,
        )
        resp.raise_for_status()
        data = resp.json()

        if first:
            print(
                f"thresholds: min={data['min_retrieval_score']}, "
                f"gray_zone_upper={data['gray_zone_upper']}\n"
            )
            first = False

        top = data.get("top_score")
        top_s = f"{top:.3f}" if top is not None else "n/a"
        gate1 = data["gate1_intent"]
        gate2 = data["gate2_decision"]
        llm = "LLM yes" if data["would_call_llm"] else "LLM no "

        print(
            f"{label} | raw top: {top_s} | gate1={gate1} | gate2={gate2} | "
            f"{llm} | {question}"
        )


if __name__ == "__main__":
    main()
