# agentic_rag — Deep Agent graph behind production POST /ask

`app/main.py`'s `POST /ask` (port 8000) is served by the Deep Agent graph
assembled here, not by calling the retrieval pipeline directly. There is no
separate standalone service — the `:8001` experiment server has been
removed now that this graph is the production path.

## Architecture

```
app/main.py  POST /ask  (:8000)
        │
        ▼
agentic_rag/invoke.py   ask_via_graph()
        │  Gate 1 (greeting) short-circuits here
        ▼
agentic_rag/agent.py    graph.invoke(...)
        │  model decides whether/how to call the tool
        ▼
agentic_rag/tools/corpus_qa.py   answer_corpus_question (@tool)
        │  wraps the existing linear pipeline
        ▼
app/agents/qa.py        answer_question()  (retrieval + gates + LLM synthesis)
```

If the graph finishes a run without a valid `answer_corpus_question` tool
result (e.g. the model tried to answer from memory instead of calling the
tool), `ask_via_graph` raises `AgentSkippedRagError` and `POST /ask` returns
HTTP 502. There is intentionally no fallback to the linear pipeline — a
skipped tool call is a bug in agent behavior we want visible, not masked.

## Setup

`deepagents`, `langchain`, `langchain-ollama`, and `langchain-core` are part
of the main `agent-service/requirements.txt` — no separate install step.
Reuse the parent `.env` for Ollama + Qdrant settings (or copy
`agentic_rag/.env.example` if you need agentic-specific overrides).

## Run

```powershell
cd agent-service
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

```powershell
curl -X POST http://localhost:8000/ask -H "Content-Type: application/json" -d "{\"query\":\"What is DPR?\"}"
```

Swagger: http://localhost:8000/docs

## Test without HTTP

```powershell
.venv\Scripts\python.exe agentic_rag\scripts\test_invoke.py "What problem does DPR solve?"
.venv\Scripts\python.exe agentic_rag\scripts\scratch_agent.py "hi"
```

## Compare agentic vs the linear pipelines (Method A / Method B)

```powershell
# Stop uvicorn first — embedded Qdrant allows one process at a time
.venv\Scripts\python.exe scripts\compare_ask_paths.py --qid Q3

# Demo Day suite: broad → expect A; boundary (chunk-cut) → expect B
.venv\Scripts\python.exe scripts\compare_ask_paths.py --suite demo-ab
```

Runs the same question through `answer_question` (Method A),
`answer_question_sentence_window` (Method B), and (single-qid mode)
`ask_via_graph` (production `/ask`) in-process, and reports LLM-judge
scores + a gold-hint pass/fail for the winning method. The `demo-ab`
suite skips agentic and prints hypothesis match rates by question type.

## Layout

| Path | Role |
|------|------|
| `invoke.py` | Graph -> `AskResult` adapter used by `POST /ask`; owns Gate 1 and the fail-loud `AgentSkippedRagError` contract |
| `agent.py` | `create_deep_agent()` assembly |
| `tools/` | `@tool` wrappers over existing `app/` code |
| `AGENTS.md` | Behavior in Markdown (loaded via `memory=`; the former `skills/` dir was folded into the system prompt when the built-in `read_file` tool was excluded — issue #108) |

## Hermetic tests

The pytest suite (`agent-service/tests/`) mostly avoids importing
`agentic_rag.agent` directly, since that pulls in
`deepagents`/`langchain-ollama` and would require a real model to run
deterministically. (`tests/test_agent_graph_tools.py` is the exception: it
imports the real module to assert the built-in tool exclusion from issue
#108, patching `ChatOllama._generate` so no Ollama is needed.) Otherwise,
tests patch
`sys.modules["agentic_rag.agent"]` with a fake module exposing a fake
`graph` before calling `ask_via_graph` — see
`tests/test_invoke_agentic.py`. Route-level tests patch
`app.main.ask_via_graph` directly — see `tests/test_ask_agentic_route.py`.
