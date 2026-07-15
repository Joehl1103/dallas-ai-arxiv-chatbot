from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import httpx
from ollama import Client

from app.providers.base import EmbeddingProvider, LLMProvider


def _is_network_error(exc: BaseException) -> bool:
    """True for connection/timeouts — do not mask these with a legacy API retry."""
    if isinstance(exc, (ConnectionError, TimeoutError, OSError)):
        return True
    return isinstance(exc, httpx.HTTPError)


class OllamaProvider(LLMProvider, EmbeddingProvider):
    def __init__(
        self,
        base_url: str,
        llm_model: str,
        embed_model: str,
        timeout_seconds: float = 120.0,
    ) -> None:
        self._client = Client(host=base_url, timeout=timeout_seconds)
        self._llm_model = llm_model
        self._embed_model = embed_model

    def generate(self, prompt: str) -> str:
        response = self._client.generate(model=self._llm_model, prompt=prompt)
        return str(response.get("response", "")).strip()

    def generate_stream(self, prompt: str) -> Iterator[str]:
        """
        Yield successive text pieces from Ollama while the model generates.

        Ollama's stream=True API returns many small dict chunks; each may contain
        a "response" string fragment. We yield only non-empty fragments so callers
        can forward them as UI tokens without blank events.
        """
        try:
            stream = self._client.generate(
                model=self._llm_model,
                prompt=prompt,
                stream=True,
            )
        except Exception as exc:
            if _is_network_error(exc):
                raise RuntimeError(
                    "Cannot reach Ollama for generation. "
                    "Check OLLAMA_BASE_URL and that `ollama serve` is running."
                ) from exc
            raise

        for chunk in stream:
            # Newer ollama clients yield GenerateResponse objects (mapping-like);
            # older ones yield plain dicts. Accept both.
            if isinstance(chunk, dict):
                piece = chunk.get("response", "")
            else:
                piece = getattr(chunk, "response", "")
            if piece:
                yield str(piece)

    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []

        # Preferred modern API.
        try:
            response = self._client.embed(model=self._embed_model, input=texts)
            embeddings = _extract_embeddings(response)
            if embeddings:
                return embeddings
        except Exception as exc:
            if _is_network_error(exc):
                raise RuntimeError(
                    "Cannot reach Ollama for embeddings. "
                    "Check OLLAMA_BASE_URL and that `ollama serve` is running."
                ) from exc
            # Fall through to compatibility API for older server/client pairs.

        # Compatibility API for older client/server combinations.
        vectors: list[list[float]] = []
        for text in texts:
            try:
                response = self._client.embeddings(model=self._embed_model, prompt=text)
            except Exception as exc:
                if _is_network_error(exc):
                    raise RuntimeError(
                        "Cannot reach Ollama for embeddings. "
                        "Check OLLAMA_BASE_URL and that `ollama serve` is running."
                    ) from exc
                raise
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
