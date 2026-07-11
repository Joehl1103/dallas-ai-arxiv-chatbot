"""
Deep Agent assembly for ArXivRAG (experimental — lives under agentic_rag/).

Run: .venv\\Scripts\\python.exe agentic_rag\\scripts\\scratch_agent.py
"""

from pathlib import Path

from deepagents import create_deep_agent

from agentic_rag.models import model
from agentic_rag.tools.corpus_qa import answer_corpus_question

_ROOT = Path(__file__).resolve().parent

SYSTEM_PROMPT = """You are the ArXiv RAG research assistant for a fixed corpus of papers.

CRITICAL: You have NO reliable knowledge of these papers except via tools.
For ANY question about DPR, RAG, REALM, FiD, Self-RAG, or paper content,
you MUST call answer_corpus_question before answering. Never guess from
pretraining. If the user greets you, reply briefly without tools.
"""


def build_graph():
    """Single assembly point — add subagents/tools here as the system grows."""
    return create_deep_agent(
        model=model,
        name="arxiv-rag-assistant",
        tools=[answer_corpus_question],
        system_prompt=SYSTEM_PROMPT,
        skills=[str(_ROOT / "skills")],
        memory=[str(_ROOT / "AGENTS.md")],
    )


graph = build_graph()
