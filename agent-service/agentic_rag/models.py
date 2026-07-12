"""Single import point for LangChain chat models (Deep Agents pattern)."""

from langchain_ollama import ChatOllama

from app.settings import get_settings

_settings = get_settings()

model = ChatOllama(
    model=_settings.llm_model,
    base_url=_settings.ollama_base_url,
    temperature=0,
)
