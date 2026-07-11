"""Input gates: cheap intent classification before the QA pipeline."""
from __future__ import annotations

import string
from enum import Enum

GREETING_WORDS = frozenset(
    {"hi", "hello", "hey", "thanks", "thank", "bye", "goodbye", "yo", "greetings"}
)


class Intent(Enum):
    GREETING = "greeting"
    QUESTION = "question"   # default: let the pipeline (and Gate 2) decide


def classify_intent(query: str) -> Intent:
    """Gate 1: text-only heuristic. Conservative by design —
    when unsure, return QUESTION and let retrieval evidence decide."""
    # your rule: short + not a question + contains a greeting word
    text = query.strip().lower()
    words = [w.strip(string.punctuation) for w in text.split()]
    if len(text) < 50 and "?" not in text and any(w in GREETING_WORDS for w in words):
        return Intent.GREETING
    return Intent.QUESTION

if __name__ == "__main__":
    cases = [("hi", Intent.GREETING), ("hello there", Intent.GREETING),
             ("thanks!", Intent.GREETING), ("How is DPR trained?", Intent.QUESTION),
             ("hierarchical retrieval methods?", Intent.QUESTION),
             ("hi, can you explain how DPR is trained?", Intent.QUESTION)]
    for text, expected in cases:
        got = classify_intent(text)
        assert got == expected, f"{text!r}: got {got}, expected {expected}"
    print("gate 1: all cases pass")