"""
Deep Agent assembly for ArXivRAG (experimental — lives under agentic_rag/).

Run: .venv\\Scripts\\python.exe agentic_rag\\scripts\\scratch_agent.py
"""

from pathlib import Path

from deepagents import HarnessProfile, create_deep_agent, register_harness_profile
from langgraph.graph.state import CompiledStateGraph

from agentic_rag.models import model
from agentic_rag.tools.corpus_qa import answer_corpus_question

_ROOT = Path(__file__).resolve().parent

# create_deep_agent ships a built-in tool suite (filesystem, todos, subagents)
# and merges our tools ON TOP of it — passing `tools=` never removes a
# built-in. qwen2.5:7b, handed ~10 tools, reached for read_file/grep with
# hallucinated paths instead of the corpus RAG tool, then answered from
# pretraining — tripping the fail-loud AgentSkippedRagError guard (issue
# #108). Excluding every built-in makes answer_corpus_question the only tool
# the model can call.
#
# "execute" only appears when an execution backend is configured (it doesn't
# here); excluding it anyway is a harmless no-op safeguard.
_EXCLUDED_BUILTIN_TOOLS = frozenset(
    {
        "write_todos",
        "ls",
        "read_file",
        "write_file",
        "edit_file",
        "glob",
        "grep",
        "execute",
        "task",
    }
)

# Provider-wide key: profile keys reject a second colon, so the model-specific
# key "ollama:qwen2.5:7b" is invalid — and llm_model is configurable via
# settings anyway. Keying on "ollama" covers any ChatOllama model via the
# registry's provider fallback. Must run before build_graph().
register_harness_profile(
    "ollama",
    HarnessProfile(excluded_tools=_EXCLUDED_BUILTIN_TOOLS),
)

SYSTEM_PROMPT = """You are the ArXiv RAG research assistant for a fixed corpus of papers.

CRITICAL: You have NO reliable knowledge of these papers except via tools.
For ANY question about DPR, RAG, REALM, FiD, Self-RAG, or paper content,
you MUST call answer_corpus_question before answering. Never guess from
pretraining. If the user greets you, reply briefly and invite a research
question without calling a tool.

When answering from the corpus:
1. Call answer_corpus_question with the user's question verbatim (or a clear restatement).
2. Answer only using evidence retrieved from the indexed paper corpus.
3. Present the tool's answer faithfully; do not add facts the tool did not
   provide, and do not invent citations or paper titles.
4. Return the answer; mention how many sources were retrieved if useful.
5. If the tool says evidence is insufficient, tell the user to rephrase or
   narrow the question to a paper.
6. Keep replies concise unless the user asks for detail.
"""


def build_graph() -> CompiledStateGraph:
    """Single assembly point — add subagents/tools here as the system grows."""
    # No `skills=`: the skills middleware's prompt tells the model to load
    # skill bodies via read_file, which is excluded above. The lone qa skill's
    # steps are folded into SYSTEM_PROMPT instead.
    return create_deep_agent(
        model=model,
        name="arxiv-rag-assistant",
        tools=[answer_corpus_question],
        system_prompt=SYSTEM_PROMPT,
        memory=[str(_ROOT / "AGENTS.md")],
    )


graph = build_graph()
