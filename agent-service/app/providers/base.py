from typing import Protocol


class LLMProvider(Protocol):
    def generate(self, prompt: str) -> str:
        """Generate a text response for a prompt."""


class EmbeddingProvider(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]:
        """Generate embedding vectors for input texts."""
