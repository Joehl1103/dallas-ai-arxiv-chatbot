"""Shared fixtures for the agent-service pytest suite.

These tests are hermetic: no Ollama, no Qdrant, no network. The retriever and
LLM boundaries are faked so the `/ask` gate + synthesis logic can be exercised
deterministically in CI.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.agents.retriever import RetrievedChunk
from app.main import app


@pytest.fixture()
def client() -> TestClient:
    return TestClient(app)


class FakeLLM:
    """Stand-in for the Ollama LLM provider used by the QA agent."""

    def __init__(self, response: str = "DPR is trained with a dual-encoder objective [1].") -> None:
        self.response = response
        self.prompts: list[str] = []

    def generate(self, prompt: str) -> str:
        self.prompts.append(prompt)
        return self.response


def make_chunk(score: float, *, n: int = 1) -> RetrievedChunk:
    """Build a RetrievedChunk with a controllable retrieval score."""
    return RetrievedChunk(
        chunk_id=f"chunk-{n}",
        score=score,
        text="DPR learns dense embeddings for questions and passages.",
        title="Dense Passage Retrieval for Open-Domain Question Answering",
        arxiv_id="2004.04906",
        section="Method",
        chunk_index=n,
    )
