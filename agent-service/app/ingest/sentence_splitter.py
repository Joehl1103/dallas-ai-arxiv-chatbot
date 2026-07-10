from __future__ import annotations
from app.settings import get_settings

import re

_SENTENCE_BOUNDARY = re.compile(r"(?<=[.!?])\s+")


def split_sentences(text: str, min_chars: int = 20) -> list[str]:
    """Split section text into sentence-like units."""
    normalized = " ".join(text.split())
    if not normalized:
        return []

    parts = _SENTENCE_BOUNDARY.split(normalized)
    sentences: list[str] = []
    buffer = ""
    for part in parts:
        candidate = f"{buffer} {part}".strip() if buffer else part.strip()
        if not candidate:
            continue
        if len(candidate) < min_chars and sentences:
            sentences[-1] = f"{sentences[-1]} {candidate}".strip()
            buffer = ""
        elif len(candidate) < min_chars:
            buffer = candidate
        else:
            if buffer:
                candidate = f"{buffer} {candidate}".strip()
                buffer = ""
            sentences.append(candidate)
    if buffer:
        if sentences:
            sentences[-1] = f"{sentences[-1]} {buffer}".strip()
        else:
            sentences.append(buffer)
    return _enforce_max_length(sentences, get_settings().embed_max_sentence_chars)


def build_window_text(sentences: list[str], index: int, window_size: int = 2) -> str:
    """Return neighboring sentences around index as expanded context."""
    if not sentences:
        return ""
    start = max(0, index - window_size)
    end = min(len(sentences), index + window_size + 1)
    return " ".join(sentences[start:end]).strip()

def _enforce_max_length(sentences: list[str], max_chars: int) -> list[str]:
    """Enforce a maximum length for each sentence."""
    bounded = []
    for sentence in sentences:
        while len(sentence) > max_chars:
            bounded.append(sentence[:max_chars])
            sentence = sentence[max_chars:]
        if sentence:
            bounded.append(sentence)
    return bounded

