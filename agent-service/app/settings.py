from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict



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
