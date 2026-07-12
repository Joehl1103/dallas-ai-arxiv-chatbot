# Plan — Issue #49: Make agentic RAG the production /ask path

Source: conversation plan approved 2026-07-12; issue https://github.com/Joehl1103/dallas-ai-arxiv-chatbot/issues/49
Branch: `feature/49-agentic-ask-default` (worktree `.worktrees/issue-49`), stacked on `feat/agentic-rag-and-metrics-dashboard` (PR #48).

## Stages (one commit each)

1. **Fail-loud invoke path** — In `agent-service/agentic_rag/invoke.py`, remove the
   silent fallback to `answer_question()` in `ask_via_graph()`. If no
   `answer_corpus_question` ToolMessage yields a valid `AskResult` on a non-greeting
   query, raise a dedicated exception (e.g. `AgentSkippedRagError`). TDD: write the
   failing tests first (graph mocked — no Ollama/Qdrant).
2. **Route /ask through the graph** — In `agent-service/app/main.py`, replace the
   `ask()` body with a call to `ask_via_graph(request.query, k=request.k,
   arxiv_id=request.arxiv_id)`; map `AgentSkippedRagError` to an HTTP 502 with a clear
   detail message. Greeting gate stays inside `ask_via_graph`. Tests: agentic route
   happy path (mocked graph returning tool AskResult JSON), greeting path, fail-loud
   502 path.
3. **Dependencies + dead code** — Merge `agentic_rag/requirements-agentic.txt` into
   `agent-service/requirements.txt`; delete `requirements-agentic.txt`,
   `agentic_rag/server.py`, and `agentic_rag/__main__.py` (the standalone :8001
   server is dead once :8000 is agentic). Update any references (README run
   instructions, compare_ask_paths.py if it targets :8001).
4. **Docs** — Update `agent-service/README.md`, `agentic_rag/README.md`, and repo
   `CLAUDE.md` to describe the single agentic `/ask` path.

## Constraints

- `answer_question()` remains — still used by `/ask/sentence-window`, the tool
  itself (`agentic_rag/tools/corpus_qa.py`), and eval scripts. Only the *fallback
  call* in `ask_via_graph` dies.
- Hermetic tests only: mock `agentic_rag.agent.graph` (note the lazy import inside
  `ask_via_graph` — patch `agentic_rag.agent.graph`, not a local name).
- Backend/frontend contracts unchanged; backend already maps agent 5xx to 502.
- No secrets; `.env` stays gitignored.
