from __future__ import annotations

from collections.abc import Iterator
from typing import Protocol


class LLMProvider(Protocol):
    def generate(self, prompt: str) -> str:
        """Generate a full text response for a prompt (buffered)."""

    def generate_stream(self, prompt: str) -> Iterator[str]:
        """Yield text chunks as the model produces them (for token streaming)."""


class EmbeddingProvider(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]:
        """Generate embedding vectors for input texts."""
