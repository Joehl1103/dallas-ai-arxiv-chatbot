#!/usr/bin/env python3
"""Demo deck builder note.

The unified deck is now a hand-maintained 3-slide HTML file:

    docs/demo/demo-ab-unified.html

Slides:
  1. Current architecture — Naive RAG (Method A, chat path)
  2. Future state — Sentence-retrieval window (Method B)
  3. Evals — A/B + LLM-as-a-judge (offline)

Previously this script generated a long A/B results deck from JSON.
Edit demo-ab-unified.html directly; do not regenerate from old JSON.
"""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent
DECK = ROOT / "demo-ab-unified.html"


def main() -> None:
    if not DECK.exists():
        raise SystemExit(f"Missing deck: {DECK}")
    print(f"Deck is hand-maintained at: {DECK}")
    print("Slides: (1) Naive RAG  (2) Sentence retrieval  (3) Evals / LLM-as-a-judge")
    print("Open that file in a browser — no rebuild step required.")


if __name__ == "__main__":
    main()
