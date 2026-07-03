from __future__ import annotations

"""LLM generation helpers with token accounting for evaluation."""

import re

from app.providers.factory import get_llm
from app.settings import get_settings

_SCORE_PATTERN = re.compile(r"(0\.\d+|1\.0|1|0)")


def generate_with_tokens(prompt: str) -> tuple[str, int]:
    """Generate text and return approximate token count."""
    settings = get_settings()
    if settings.llm_provider == "ollama":
        return _ollama_generate_with_tokens(prompt)
    text = get_llm().generate(prompt)
    return text, _estimate_tokens(prompt) + _estimate_tokens(text)


def _ollama_generate_with_tokens(prompt: str) -> tuple[str, int]:
    from ollama import Client

    settings = get_settings()
    client = Client(host=settings.ollama_base_url)
    response = client.generate(model=settings.llm_model, prompt=prompt)
    text = str(response.get("response", "")).strip()
    prompt_tokens = int(response.get("prompt_eval_count") or 0)
    completion_tokens = int(response.get("eval_count") or 0)
    total = prompt_tokens + completion_tokens
    if total <= 0:
        total = _estimate_tokens(prompt) + _estimate_tokens(text)
    return text, total


def _estimate_tokens(text: str) -> int:
    if not text:
        return 0
    return max(1, len(text.split()))


def parse_score(raw: str) -> float:
    """Parse a 0-1 score from judge output (prefer the last number on the line)."""
    text = raw.strip()
    if not text:
        return 0.0
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    candidate = lines[-1] if lines else text
    matches = _SCORE_PATTERN.findall(candidate)
    if not matches:
        matches = _SCORE_PATTERN.findall(text)
    if not matches:
        return 0.0
    value = float(matches[-1])
    return max(0.0, min(value, 1.0))


def score_label(value: float) -> str:
    if value >= 0.75:
        return "high"
    if value >= 0.55:
        return "medium"
    return "low"
