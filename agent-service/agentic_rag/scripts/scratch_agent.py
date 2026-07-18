"""
Minimal Deep Agent smoke test (mirrors lca-deepagents m1.2 + m1.5).

Prerequisites:
  - ollama serve
  - Qdrant running with papers indexed (same as scripts/test_ask.py)
  - Run from agent-service/ with .venv active

Usage:
  python agentic_rag/scripts/scratch_agent.py
  python agentic_rag/scripts/scratch_agent.py "What problem does DPR solve?"
  python agentic_rag/scripts/scratch_agent.py --mode stream "..."
  python agentic_rag/scripts/scratch_agent.py --mode invoke "..."
  python agentic_rag/scripts/scratch_agent.py --mode both "..."   # default

Modes:
  invoke  - run the graph to completion, print only the final answer.
  stream  - watch the agent step-by-step (each node, tool call, and message).
  both    - run invoke first, then stream, so you can compare the two.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from dotenv import load_dotenv

# agent-service/ on path for `app.*` imports
SERVICE_ROOT = Path(__file__).resolve().parents[2]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

# Load agent-service/.env into the real process environment BEFORE importing the
# graph. pydantic-settings only populates its own Settings object, not os.environ,
# but LangSmith reads os.environ directly — so without this, LANGSMITH_* vars are
# invisible and tracing silently never activates. Importing the graph is what
# initializes the LangChain/LangSmith machinery, so the load must happen first.
load_dotenv(SERVICE_ROOT / ".env")

from agentic_rag.agent import graph  # noqa: E402

DEFAULT_QUERY = "What problem does the DPR paper solve?"


def build_input(query: str) -> dict:
    """Build the graph input payload. Shared by both modes so they stay in sync."""
    return {"messages": [{"role": "user", "content": query}]}


def run_invoke(query: str) -> None:
    """Run the graph to completion and print only the final answer.

    .invoke() runs the whole graph and returns a single final state dict,
    so we can read the last message directly — no iteration needed.
    """
    print("=== invoke mode ===")
    final_state = graph.invoke(build_input(query))
    print("Agent:", final_state["messages"][-1].content)


def run_stream(query: str) -> None:
    """Run the graph and print each step as the agent progresses.

    .stream() returns a generator, not a final dict. Each item it yields is
    the graph's full state *after one more step* — so iterating over it lets
    us watch the agent progress node-by-node instead of only seeing the end.
    stream_mode="values" means each yielded item is the whole state dict
    (the same shape .invoke() would have returned at the end).
    """
    print("=== stream mode ===")
    final_state = None
    for step_number, state in enumerate(
        graph.stream(build_input(query), stream_mode="values")
    ):
        # The newest message added in this step is the last one in the list.
        latest_message = state["messages"][-1]
        message_type = type(latest_message).__name__
        print(f"--- step {step_number}: {message_type} ---")

        # If the model decided to call a tool this step, show which tool and
        # with what arguments — this is the agent's "decision" made visible.
        tool_calls = getattr(latest_message, "tool_calls", None)
        if tool_calls:
            for call in tool_calls:
                print(f"  tool call: {call['name']}  args={call['args']}")

        # Otherwise show whatever text content this message carries.
        if latest_message.content:
            print(f"  content: {latest_message.content}")

        final_state = state

    # If the stream yielded nothing (e.g. the graph aborted immediately),
    # final_state is still None — bail out instead of crashing on it.
    if final_state is None:
        print("\nAgent: (graph produced no output)")
        return

    # After the loop, final_state holds the last state the graph reached.
    print("\nAgent:", final_state["messages"][-1].content)


def parse_args() -> argparse.Namespace:
    """Read the query and --mode flag from the command line."""
    parser = argparse.ArgumentParser(description="Deep Agent scratch runner.")
    parser.add_argument(
        "query",
        nargs="?",
        default=DEFAULT_QUERY,
        help="The question to ask the agent.",
    )
    parser.add_argument(
        "--mode",
        choices=["invoke", "stream", "both"],
        default="both",
        help="Which runner(s) to use (default: both).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    query = args.query
    mode = args.mode

    print(f"User: {query}\n")

    if mode == "invoke":
        run_invoke(query)
    elif mode == "stream":
        run_stream(query)
    else:
        # "both": show the clean final answer first, then the step-by-step trace.
        run_invoke(query)
        print()
        run_stream(query)


if __name__ == "__main__":
    main()
