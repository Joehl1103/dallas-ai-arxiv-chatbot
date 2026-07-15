"""
Agentic graph assembly for ArXivRAG (lives under agentic_rag/).

We use LangChain's create_agent with *only* the corpus RAG tool.

Why not create_deep_agent's full built-in suite (grep/ls/read_file/…)?
Local chat models (e.g. qwen2.5:7b) often call those filesystem tools instead
of answer_corpus_question, which makes ask_via_graph raise AgentSkippedRagError
even though the corpus tool would have worked. For this product the agentic
decision that matters is: greet vs call the grounded corpus tool.

Run: .venv\\Scripts\\python.exe agentic_rag\\scripts\\scratch_agent.py
"""

from langchain.agents import create_agent

from agentic_rag.models import model
from agentic_rag.tools.corpus_qa import answer_corpus_question

SYSTEM_PROMPT = """You are the ArXiv RAG research assistant for an indexed corpus of papers.

CRITICAL: You have NO reliable knowledge of these papers except via tools.
Your only research tool is answer_corpus_question.
For ANY research or paper-content question, you MUST call answer_corpus_question
before answering. Never guess from pretraining.
If the user greets you, reply briefly without tools.

When calling answer_corpus_question:
- Set `query` to a retrieval-optimized search string, not only the user's casual wording.
  Expand with concrete method terms the papers would use (architecture, loss, training
  setup, positives/negatives, etc.) drawn from the question's topic.
- Pass `arxiv_id` only when the user (or the question text) clearly specifies one.
  Do not invent or memorize paper IDs.
- After the tool returns, present its grounded answer faithfully with citations.
"""


def build_graph():
    """Single assembly point — add tools here as the system grows."""
    return create_agent(
        model=model,
        tools=[answer_corpus_question],
        system_prompt=SYSTEM_PROMPT,
        name="arxiv-rag-assistant",
    )


graph = build_graph()
