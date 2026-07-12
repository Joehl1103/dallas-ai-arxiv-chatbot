"""Gate + synthesis behavior for the paper-question flow:

A paper question returns an answer **with sources** (retrieval + grounded
generation), and low-confidence retrieval is refused rather than answered.

These test `app.agents.qa.answer_question` directly (not the HTTP `/ask`
route). POST /ask is now agentic (routed through the Deep Agent graph via
ask_via_graph — see test_ask_agentic_route.py and test_invoke_agentic.py),
so its gate logic is only reached if the agent's LLM decides to call the
answer_corpus_question tool, which is itself a live model decision and not
hermetic to assert on through the HTTP layer. `answer_question` is the
function that tool wraps (agentic_rag/tools/corpus_qa.py), and it's a
plain, directly-callable function — testing it here keeps this suite
hermetic (no Ollama, no Qdrant) while still covering the exact same
gate/citation logic.

The retriever and LLM are faked (see conftest.py) so these run without
Ollama or Qdrant.
"""
from __future__ import annotations

from app.agents import qa
from app.settings import get_settings
from tests.conftest import FakeLLM, make_chunk


# --- Paper question -> answer with sources -----------------------------------


def test_paper_question_returns_answer_with_sources(monkeypatch):
    fake_llm = FakeLLM("DPR is trained with a contrastive dual-encoder loss [1].")
    # A confident retrieval hit (score above the gray-zone upper bound).
    monkeypatch.setattr(qa, "retrieve_chunks", lambda **kwargs: [make_chunk(0.82)])
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)

    result = qa.answer_question(query="How is DPR trained?", k=5, arxiv_id="2004.04906")

    assert result.answer == "DPR is trained with a contrastive dual-encoder loss [1]."

    assert len(result.sources) == 1
    source = result.sources[0]
    # The citation shape the frontend/backend contract depends on.
    assert source.n == 1
    assert source.title == "Dense Passage Retrieval for Open-Domain Question Answering"
    assert source.arxiv_id == "2004.04906"
    assert source.section == "Method"
    assert source.text
    assert source.chunk_id == "chunk-1"

    # The LLM was actually invoked with a grounded prompt containing the context.
    assert fake_llm.prompts, "expected the LLM to be called for a real question"
    assert "[1]" in fake_llm.prompts[0]


def test_low_score_question_is_refused_without_sources(monkeypatch):
    """Gate 2: below min_retrieval_score -> out-of-corpus refusal, no LLM call."""
    fake_llm = FakeLLM()
    settings = get_settings()
    monkeypatch.setattr(
        qa, "retrieve_chunks", lambda **kwargs: [make_chunk(settings.min_retrieval_score - 0.1)]
    )
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)

    result = qa.answer_question(query="What is the best pizza topping?")

    assert result.sources == []
    assert "doesn't seem to be covered" in result.answer
    assert fake_llm.prompts == [], "refused questions must not call the LLM"


def test_gray_zone_question_is_refused_without_sources(monkeypatch):
    """Gate 2: score in [min, gray_upper) -> weak-match refusal, no LLM call."""
    fake_llm = FakeLLM()
    settings = get_settings()
    gray_score = (settings.min_retrieval_score + settings.gray_zone_upper) / 2
    monkeypatch.setattr(qa, "retrieve_chunks", lambda **kwargs: [make_chunk(gray_score)])
    monkeypatch.setattr(qa, "get_llm", lambda: fake_llm)

    result = qa.answer_question(query="How do transformers work?")

    assert result.sources == []
    assert "weak match" in result.answer
    assert fake_llm.prompts == []


def test_empty_retrieval_returns_no_context_message(monkeypatch):
    monkeypatch.setattr(qa, "retrieve_chunks", lambda **kwargs: [])
    monkeypatch.setattr(qa, "get_llm", lambda: FakeLLM())

    result = qa.answer_question(query="Something not in the corpus at all?")

    assert result.sources == []
    assert "could not find relevant context" in result.answer


def test_ask_rejects_empty_query(client):
    """The request contract requires a non-empty query. This still goes
    through the real HTTP route/pydantic validation, which happens before
    ask_via_graph is ever called — no agent/LLM involvement."""
    response = client.post("/ask", json={"query": ""})
    assert response.status_code == 422
