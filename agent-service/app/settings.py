from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

# The seed corpus: the arXiv ids ingested by default when POST /ingest (or
# /ingest/sentence-window) is called with no arxiv_ids in the body. This is
# the single definition — app/main.py and streamlit_app.py both import it
# rather than keeping their own copies.
DEFAULT_ARXIV_IDS: list[str] = [
    "2004.04906",
    "2002.08909",
    "2005.11401",
    "2007.01282",
    "2310.11511",
]


class Settings(BaseSettings):
    llm_provider: str = "ollama"
    ollama_base_url: str = "http://localhost:11434"
    llm_model: str = "qwen2.5:7b"
    embed_model: str = "nomic-embed-text"
    embed_max_sentence_chars: int = 1000
    math_alttext_max_chars: int = 300
    min_retrieval_score: float = 0.50
    gray_zone_upper: float = 0.55
    min_retrieval_score_b: float = 0.55
    gray_zone_upper_b: float = 0.70
    ollama_timeout_seconds: float = 120.0

    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="",
        extra="ignore",
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
