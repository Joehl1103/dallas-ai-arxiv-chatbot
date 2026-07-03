from __future__ import annotations

from typing import Any

from ollama import Client

from app.providers.base import EmbeddingProvider, LLMProvider


class OllamaProvider(LLMProvider, EmbeddingProvider):
    def __init__(self, base_url: str, llm_model: str, embed_model: str) -> None:
        self._client = Client(host=base_url)
        self._llm_model = llm_model
        self._embed_model = embed_model

    def generate(self, prompt: str) -> str:
        response = self._client.generate(model=self._llm_model, prompt=prompt)
        return str(response.get("response", "")).strip()

    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []

        # Preferred modern API.
        try:
            response = self._client.embed(model=self._embed_model, input=texts)
            embeddings = _extract_embeddings(response)
            if embeddings:
                return embeddings
        except Exception:
            # Fall through to compatibility API below.
            pass

        # Compatibility API for older client/server combinations.
        vectors: list[list[float]] = []
        for text in texts:
            response = self._client.embeddings(model=self._embed_model, prompt=text)
            vector = response.get("embedding")
            if not isinstance(vector, list):
                raise ValueError("Ollama embeddings API returned an invalid embedding.")
            vectors.append([float(item) for item in vector])
        return vectors


def _extract_embeddings(response: Any) -> list[list[float]]:
    if isinstance(response, dict):
        raw_embeddings = response.get("embeddings")
        if isinstance(raw_embeddings, list):
            extracted: list[list[float]] = []
            for vector in raw_embeddings:
                if isinstance(vector, list):
                    extracted.append([float(item) for item in vector])
            return extracted
    return []
