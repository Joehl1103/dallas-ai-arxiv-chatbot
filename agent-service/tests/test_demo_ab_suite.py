"""Hermetic checks for the demo-ab suite CSV (no Ollama/Qdrant)."""
from __future__ import annotations

import csv
from pathlib import Path

SUITE_PATH = Path(__file__).resolve().parents[1] / "eval_data" / "demo_ab_suite.csv"


def test_demo_ab_suite_has_broad_and_boundary_rows():
    with SUITE_PATH.open(newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) >= 4
    types = {row["type"] for row in rows}
    assert "broad" in types
    assert "boundary" in types
    for row in rows:
        assert row["expected_winner"] in {"A", "B"}
        assert row["query"].strip()
        if row["type"] == "broad":
            assert row["expected_winner"] == "A"
        if row["type"] == "boundary":
            assert row["expected_winner"] == "B"
