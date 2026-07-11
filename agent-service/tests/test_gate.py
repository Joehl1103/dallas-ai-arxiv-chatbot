"""Gate 1 intent classification (agent-service/app/agents/gate.py)."""
from __future__ import annotations

import pytest

from app.agents.gate import Intent, classify_intent


@pytest.mark.parametrize(
    "text",
    ["hi", "hello there", "thanks!", "hey", "goodbye", "yo"],
)
def test_greetings_classify_as_greeting(text: str) -> None:
    assert classify_intent(text) is Intent.GREETING


@pytest.mark.parametrize(
    "text",
    [
        "How is DPR trained?",
        "hierarchical retrieval methods?",
        "hi, can you explain how DPR is trained?",  # greeting word but a real question
        "What datasets does RAG use",
    ],
)
def test_questions_classify_as_question(text: str) -> None:
    assert classify_intent(text) is Intent.QUESTION
