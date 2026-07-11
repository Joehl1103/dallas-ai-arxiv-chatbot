"""
Minimal Deep Agent smoke test (mirrors lca-deepagents m1.2 + m1.5).

Prerequisites:
  - ollama serve
  - Qdrant running with papers indexed (same as scripts/test_ask.py)
  - Run from agent-service/ with .venv active

Usage:
  .venv\\Scripts\\python.exe agentic_rag\\scripts\\scratch_agent.py
  .venv\\Scripts\\python.exe agentic_rag\\scripts\\scratch_agent.py "What problem does DPR solve?"
"""

from __future__ import annotations

import sys
from pathlib import Path

# agent-service/ on path for `app.*` imports
SERVICE_ROOT = Path(__file__).resolve().parents[2]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from agentic_rag.agent import graph  # noqa: E402


def main() -> None:
    query = (
        sys.argv[1]
        if len(sys.argv) > 1
        else "What problem does the DPR paper solve?"
    )
    print(f"User: {query}\n")
    result = graph.invoke({"messages": [{"role": "user", "content": query}]})
    print("Agent:", result["messages"][-1].content)


if __name__ == "__main__":
    main()
