"""Regression tests for issue #108: built-in deepagents tools must be excluded.

`create_deep_agent` merges a built-in tool suite (read_file, grep, ls, ...)
on top of whatever `tools=` we pass — it never removes a built-in. qwen2.5:7b
picked read_file/grep over the corpus RAG tool, answered from pretraining,
and tripped the fail-loud AgentSkippedRagError guard. The fix registers a
provider-wide ("ollama") harness profile whose `excluded_tools` strips every
built-in, leaving `answer_corpus_question` as the only tool the model can see.

Unlike the rest of the suite, this module imports the real `agentic_rag.agent`
(and therefore `deepagents` + `langchain-ollama`, both in requirements.txt).
Building the graph never contacts Ollama — only invoking it does, and the one
invoke-based test patches `ChatOllama._generate` so no network is touched.
"""
from __future__ import annotations

from typing import Any
from unittest.mock import patch

import pytest

deepagents = pytest.importorskip("deepagents")
pytest.importorskip("langchain_ollama")

from langchain_core.messages import AIMessage  # noqa: E402
from langchain_core.outputs import ChatGeneration, ChatResult  # noqa: E402
from langchain_ollama import ChatOllama  # noqa: E402

from agentic_rag import agent as agent_module  # noqa: E402

# The full built-in suite from the create_deep_agent docstring. "execute" only
# appears when an execution backend is configured, but excluding it is a
# harmless no-op and future-proofs the set.
_BUILTINS = {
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


def test_harness_profile_resolves_for_the_production_model() -> None:
    """Importing agentic_rag.agent registers an 'ollama' profile that the
    registry actually resolves for the pre-built ChatOllama instance the
    graph runs on (spec is None for pre-built models, so resolution goes
    through the provider fallback — a model-specific key would not match)."""
    from deepagents.profiles.harness.harness_profiles import _harness_profile_for_model

    profile = _harness_profile_for_model(agent_module.model, None)

    assert profile.excluded_tools == _BUILTINS


def test_excluded_set_covers_every_builtin() -> None:
    assert agent_module._EXCLUDED_BUILTIN_TOOLS == _BUILTINS


def test_model_request_contains_only_the_corpus_rag_tool() -> None:
    """Drive one model turn through the real compiled graph with the model
    call intercepted, and assert the tool list handed to the model is exactly
    [answer_corpus_question] — no filesystem/todo/subagent built-ins."""
    captured: list[list | None] = []

    def fake_generate(
        self: ChatOllama,
        messages: list,
        stop: list[str] | None = None,
        run_manager: Any = None,
        **kwargs: Any,
    ) -> ChatResult:
        captured.append(kwargs.get("tools"))
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content="done"))])

    with patch.object(ChatOllama, "_generate", fake_generate):
        agent_module.graph.invoke({"messages": [("user", "How is DPR trained?")]})

    assert captured, "expected at least one model call through the graph"
    names: set[str] = set()
    for tools in captured:
        for t in tools or []:
            fn = t.get("function", t) if isinstance(t, dict) else t
            name = fn.get("name") if isinstance(fn, dict) else getattr(fn, "name", None)
            if name:
                names.add(name)

    assert names == {"answer_corpus_question"}
