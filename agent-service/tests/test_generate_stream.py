"""Hermetic tests for OllamaProvider.generate_stream (Issue #22 slice 1).

No live Ollama: we stub Client.generate to return a fake chunk iterator.
"""

from __future__ import annotations

from app.providers.ollama import OllamaProvider


class _FakeOllamaClient:
    def __init__(self, chunks: list[dict]) -> None:
        self._chunks = chunks
        self.calls: list[dict] = []

    def generate(self, **kwargs):
        self.calls.append(kwargs)
        if kwargs.get("stream"):
            return iter(self._chunks)
        # Non-stream path unused in these tests
        return {"response": "".join(c.get("response", "") for c in self._chunks)}


def test_generate_stream_yields_non_empty_response_pieces() -> None:
    provider = OllamaProvider(
        base_url="http://localhost:11434",
        llm_model="qwen2.5:7b",
        embed_model="nomic-embed-text",
    )
    fake = _FakeOllamaClient(
        [
            {"response": "Hel"},
            {"response": ""},  # blank — should be skipped
            {"response": "lo"},
            {"response": "!"},
        ]
    )
    provider._client = fake  # type: ignore[method-assign]

    pieces = list(provider.generate_stream("Say hello"))

    assert pieces == ["Hel", "lo", "!"]
    assert fake.calls[0]["stream"] is True
    assert fake.calls[0]["model"] == "qwen2.5:7b"
    assert fake.calls[0]["prompt"] == "Say hello"


def test_generate_stream_joins_to_full_answer() -> None:
    provider = OllamaProvider(
        base_url="http://localhost:11434",
        llm_model="qwen2.5:7b",
        embed_model="nomic-embed-text",
    )
    provider._client = _FakeOllamaClient(  # type: ignore[method-assign]
        [{"response": "DPR "}, {"response": "uses "}, {"response": "dense vectors."}]
    )

    full = "".join(provider.generate_stream("What is DPR?"))
    assert full == "DPR uses dense vectors."


class _ObjChunk:
    """Stand-in for ollama.GenerateResponse (attribute access, not a dict)."""

    def __init__(self, response: str) -> None:
        self.response = response


def test_generate_stream_accepts_object_chunks() -> None:
    provider = OllamaProvider(
        base_url="http://localhost:11434",
        llm_model="qwen2.5:7b",
        embed_model="nomic-embed-text",
    )
    provider._client = _FakeOllamaClient(  # type: ignore[method-assign]
        [_ObjChunk("Hi"), _ObjChunk(""), _ObjChunk("!")]  # type: ignore[list-item]
    )

    assert list(provider.generate_stream("x")) == ["Hi", "!"]
