"""Provider-boundary errors shared by the LLM/embedding backends."""
from __future__ import annotations


class ProviderUnavailableError(RuntimeError):
    """The LLM/embedding provider (e.g. Ollama) could not be reached.

    Raised at the provider boundary on connection refusals and timeouts so the
    API layer can turn it into a clear 503 ("start Ollama") instead of an opaque
    500. Subclasses RuntimeError to stay backwards compatible with callers that
    previously caught RuntimeError.
    """
