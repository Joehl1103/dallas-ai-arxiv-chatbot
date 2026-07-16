"""Route-level coverage for the Method B / debug / summary / eval endpoints.

These handlers had no route tests before, so their error branches (400/404)
and their happy paths went unverified. Each test patches the underlying
function on `app.main` (same monkeypatch pattern as the other route tests) so
nothing touches Ollama, Qdrant, or the network.
"""
from __future__ import annotations

from app import main
from app.agents.qa import AskResult
from app.agents.retrieval_debug import RetrievalPeekResult
from app.agents.summarizer import PaperSummary, SummaryFields


# --- POST /ingest/sentence-window (Method B ingest) -------------------------


def test_ingest_sentence_window_passes_through_result(client, monkeypatch):
    """The handler forwards arxiv_ids/force and returns the pipeline result."""
    calls: list[tuple[list[str], bool]] = []

    def fake_ingest_b(arxiv_ids, force=False):
        calls.append((list(arxiv_ids), force))
        return {"method": "B", "indexed": ["2004.04906"]}

    monkeypatch.setattr(main, "ingest_arxiv_ids_sentence_window", fake_ingest_b)

    response = client.post(
        "/ingest/sentence-window",
        json={"arxiv_ids": ["2004.04906"], "force": True},
    )

    assert response.status_code == 200
    assert response.json()["indexed"] == ["2004.04906"]
    assert calls == [(["2004.04906"], True)]


# --- POST /ask/sentence-window (greeting gate + Method B answer) ------------


def test_ask_sentence_window_returns_canned_greeting(client, monkeypatch):
    """A greeting short-circuits to the canned response without retrieval."""
    def explode(**kwargs):
        raise AssertionError("answer_question_sentence_window should not run for a greeting")

    monkeypatch.setattr(main, "answer_question_sentence_window", explode)

    response = client.post("/ask/sentence-window", json={"query": "hello"})

    assert response.status_code == 200
    body = response.json()
    assert body["sources"] == []
    assert "research paper assistant" in body["answer"]


def test_ask_sentence_window_answers_real_question(client, monkeypatch):
    """A real question routes to the Method B pipeline and returns its result."""
    expected = AskResult(answer="DPR uses a dual-encoder [1].", sources=[])
    calls: list[dict] = []

    def fake_answer(*, query, k, arxiv_id):
        calls.append({"query": query, "k": k, "arxiv_id": arxiv_id})
        return expected

    monkeypatch.setattr(main, "answer_question_sentence_window", fake_answer)

    response = client.post(
        "/ask/sentence-window",
        json={"query": "How is DPR trained?", "k": 3},
    )

    assert response.status_code == 200
    assert response.json()["answer"] == expected.answer
    assert calls[0]["query"] == "How is DPR trained?"


# --- POST /debug/retrieval-score (method validation) -----------------------


def test_debug_retrieval_score_rejects_unknown_method(client):
    """An unsupported method is a 400 before any retrieval happens."""
    response = client.post(
        "/debug/retrieval-score",
        json={"query": "anything", "method": "banana"},
    )

    assert response.status_code == 400
    assert "method must be" in response.json()["detail"]


def test_debug_retrieval_score_returns_peek_for_valid_method(client, monkeypatch):
    """A valid method calls peek_retrieval_score and returns its result."""
    peek = RetrievalPeekResult(
        query="q",
        method="section",
        top_score=0.8,
        scores=[0.8, 0.5],
        gate1_intent="QUESTION",
        gate2_decision="CALL_LLM",
        would_call_llm=True,
        min_retrieval_score=0.3,
        gray_zone_upper=0.5,
    )
    monkeypatch.setattr(main, "peek_retrieval_score", lambda **kwargs: peek)

    response = client.post(
        "/debug/retrieval-score",
        json={"query": "q", "method": "section"},
    )

    assert response.status_code == 200
    assert response.json()["method"] == "section"


# --- POST /evaluate/compare (empty-questions guard) ------------------------


def test_evaluate_compare_400_when_no_questions(client, monkeypatch):
    """If no eval questions resolve, the handler returns 400 rather than
    running a comparison over an empty set."""
    monkeypatch.setattr(main, "load_eval_questions", lambda **kwargs: [])

    def explode(**kwargs):
        raise AssertionError("run_method_comparison should not run with no questions")

    monkeypatch.setattr(main, "run_method_comparison", explode)

    response = client.post("/evaluate/compare", json={"arxiv_id": "2004.04906"})

    assert response.status_code == 400
    assert "No evaluation questions" in response.json()["detail"]


# --- POST /summary (not-indexed 404 + cached happy path) -------------------


def test_summary_404_when_paper_not_indexed(client, monkeypatch):
    """summarize_paper returns None for an un-ingested paper -> 404."""
    monkeypatch.setattr(main, "summarize_paper", lambda **kwargs: None)

    response = client.post("/summary", json={"arxiv_id": "9999.99999"})

    assert response.status_code == 404
    assert "not indexed" in response.json()["detail"]


def test_summary_returns_paper_summary_when_indexed(client, monkeypatch):
    """An indexed paper returns its PaperSummary with a 200."""
    summary = PaperSummary(
        arxiv_id="2004.04906",
        title="Dense Passage Retrieval",
        fields=SummaryFields(
            datasets_used="NQ",
            baselines_compared="BM25",
            main_result="Beats BM25",
            method_summary="Dual encoder",
            limitations="Needs training data",
        ),
        sources=[],
        cached=False,
    )
    monkeypatch.setattr(main, "summarize_paper", lambda **kwargs: summary)

    response = client.post("/summary", json={"arxiv_id": "2004.04906"})

    assert response.status_code == 200
    body = response.json()
    assert body["arxiv_id"] == "2004.04906"
    assert body["fields"]["datasets_used"] == "NQ"


# --- GET /analytics/usage (metrics + system snapshot passthrough) ----------


def test_analytics_usage_returns_request_system_and_gpu_blocks(client, monkeypatch):
    """The handler assembles request metrics, system, and gpu blocks."""
    monkeypatch.setattr(main, "snapshot", lambda: {"total_requests": 7})
    monkeypatch.setattr(main, "get_system_metrics", lambda: {"available": True})
    monkeypatch.setattr(main, "get_gpu_metrics", lambda: {"available": False})

    response = client.get("/analytics/usage")

    assert response.status_code == 200
    body = response.json()
    assert body["requests"]["total_requests"] == 7
    assert body["system"]["available"] is True
    assert body["gpu"]["available"] is False
