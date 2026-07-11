from functools import lru_cache

from app.providers.base import EmbeddingProvider, LLMProvider
from app.providers.ollama import OllamaProvider
from app.settings import get_settings


@lru_cache(maxsize=1)
def _build_ollama_provider() -> OllamaProvider:
    """Single shared Ollama client per process (avoids TCP churn per /ask)."""
    settings = get_settings()
    return OllamaProvider(
        base_url=settings.ollama_base_url,
        llm_model=settings.llm_model,
        embed_model=settings.embed_model,
        timeout_seconds=settings.ollama_timeout_seconds,
    )


def get_llm() -> LLMProvider:
    settings = get_settings()
    if settings.llm_provider.lower() == "ollama":
        return _build_ollama_provider()
    raise ValueError(f"Unsupported LLM_PROVIDER: {settings.llm_provider}")


def get_embedder() -> EmbeddingProvider:
    settings = get_settings()
    if settings.llm_provider.lower() == "ollama":
        return _build_ollama_provider()
    raise ValueError(f"Unsupported LLM_PROVIDER: {settings.llm_provider}")
