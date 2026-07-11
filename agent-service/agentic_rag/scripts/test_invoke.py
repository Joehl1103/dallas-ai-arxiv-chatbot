"""
Exercise the same path as POST /ask when AGENTIC_ASK_ENABLED=true.

Usage (from agent-service/):
  .venv\\Scripts\\python.exe agentic_rag\\scripts\\test_invoke.py
  .venv\\Scripts\\python.exe agentic_rag\\scripts\\test_invoke.py "What problem does DPR solve?"
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parents[2]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from agentic_rag.invoke import ask_via_graph  # noqa: E402


def main() -> None:
    query = sys.argv[1] if len(sys.argv) > 1 else "What problem does the DPR paper solve?"
    result = ask_via_graph(query, k=5, arxiv_id="2004.04906")
    print(json.dumps(result.model_dump(), indent=2))


if __name__ == "__main__":
    main()
