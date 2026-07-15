"""Issue #22: POST /ask is SSE through Deep Agent events."""

from __future__ import annotations

import json

from app import main
from app.agents.qa import SourceCitation


def _parse_sse_data_lines(raw: str) -> list[dict]:
    events: list[dict] = []
    for block in raw.split("\n\n"):
        block = block.strip()
        if not block.startswith("data:"):
            continue
        payload = block[len("data:") :].strip()
        if payload:
            events.append(json.loads(payload))
    return events


def test_ask_greeting_emits_status_then_done(client, monkeypatch) -> None:
    def fake_events(query, *, k=5, arxiv_id=None):
        yield {"type": "status", "phase": "greeting"}
        yield {
            "type": "done",
            "answer": "Hello! I'm your research paper assistant.",
            "sources": [],
        }

    monkeypatch.setattr(main, "iter_ask_via_graph_events", fake_events)

    response = client.post("/ask", json={"query": "hi"})
    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]

    events = _parse_sse_data_lines(response.text)
    assert events[0] == {"type": "status", "phase": "greeting"}
    assert events[1]["type"] == "done"
    assert events[1]["sources"] == []
    assert "research paper assistant" in events[1]["answer"]


def test_ask_emits_deciding_tokens_and_done(client, monkeypatch) -> None:
    source = SourceCitation(
        n=1,
        chunk_id="chunk-1",
        score=0.9,
        title="Dense Passage Retrieval for Open-Domain Question Answering",
        arxiv_id="2004.04906",
        section="Method",
        chunk_index=1,
        text="DPR learns dense embeddings.",
    )

    def fake_events(query, *, k=5, arxiv_id=None):
        yield {"type": "status", "phase": "deciding"}
        yield {"type": "status", "phase": "retrieving"}
        yield {"type": "status", "phase": "generating"}
        yield {"type": "token", "text": "Hello "}
        yield {"type": "token", "text": "world"}
        yield {
            "type": "done",
            "answer": "Hello world",
            "sources": [source.model_dump()],
        }

    monkeypatch.setattr(main, "iter_ask_via_graph_events", fake_events)

    response = client.post("/ask", json={"query": "How is DPR trained?"})
    assert response.status_code == 200

    events = _parse_sse_data_lines(response.text)
    types = [e["type"] for e in events]
    assert events[0] == {"type": "status", "phase": "deciding"}
    assert any(e.get("phase") == "retrieving" for e in events if e["type"] == "status")
    assert any(e.get("phase") == "generating" for e in events if e["type"] == "status")
    assert "token" in types
    assert types[-1] == "done"
    assert events[-1]["answer"] == "Hello world"
    assert len(events[-1]["sources"]) == 1


def test_ask_agent_skip_emits_error(client, monkeypatch) -> None:
    def fake_events(query, *, k=5, arxiv_id=None):
        yield {"type": "status", "phase": "deciding"}
        raise main.AgentSkippedRagError("graph did not call answer_corpus_question")

    monkeypatch.setattr(main, "iter_ask_via_graph_events", fake_events)

    response = client.post("/ask", json={"query": "How is DPR trained?"})
    events = _parse_sse_data_lines(response.text)

    assert events[0]["phase"] == "deciding"
    assert events[-1]["type"] == "error"
    assert "corpus RAG tool" in events[-1]["message"]
