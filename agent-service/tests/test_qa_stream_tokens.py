"""Issue #22 Slice 2: QA builds answers via generate_stream + optional on_token."""

from __future__ import annotations

from app.agents import qa
from tests.conftest import FakeLLM, make_chunk


def test_answer_question_uses_stream_and_joins(monkeypatch) -> None:
    fake_llm = FakeLLM("Hello from stream")
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)
    monkeypatch.setattr(
        qa,
        "retrieve_chunks",
        lambda query, k, arxiv_id, **kwargs: [make_chunk(0.9)],
    )

    result = qa.answer_question("How is DPR trained?")

    # FakeLLM yields "Hello " "from " "stream " → strip → exact text
    assert result.answer == "Hello from stream"
    assert len(fake_llm.prompts) == 1
    assert len(result.sources) == 1


def test_on_token_receives_each_stream_piece(monkeypatch) -> None:
    fake_llm = FakeLLM("one two three")
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)
    monkeypatch.setattr(
        qa,
        "retrieve_chunks",
        lambda query, k, arxiv_id, **kwargs: [make_chunk(0.9)],
    )

    seen: list[str] = []
    result = qa.answer_question("q", on_token=seen.append)

    assert seen == ["one ", "two ", "three "]
    assert result.answer == "one two three"


def test_gate2_refusal_does_not_call_llm(monkeypatch) -> None:
    fake_llm = FakeLLM("should not run")
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)
    monkeypatch.setattr(
        qa,
        "retrieve_chunks",
        lambda query, k, arxiv_id, **kwargs: [make_chunk(0.2)],  # below min score
    )

    result = qa.answer_question("unrelated?")

    assert fake_llm.prompts == []
    assert "won't guess" in result.answer or "doesn't seem" in result.answer
