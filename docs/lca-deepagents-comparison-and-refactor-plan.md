# ArXivRAG ↔ lca-deepagents: Comparison & Refactor Plan

Reference document from a lca-deepagents course session (Jul 10, 2026).  
Use this when opening ArXivRAG tonight to align agent architecture with Deep Agents patterns.

---

## Part 1: How the Two Projects Differ

### High-level difference

| | **lca-deepagents** | **ArXivRAG** |
|---|---|---|
| **Purpose** | Teaching repo — learn Deep Agents step by step | Product repo — full RAG chatbot over arXiv papers |
| **Shape** | `python/` labs + `thinkific/` lessons | 3 services: `app-frontend` → `app-backend` → `agent-service` |
| **Agent model** | One `create_deep_agent()` call assembles everything | Linear FastAPI pipeline: gate → retrieve → answer |
| **UI** | Scripts + late capstone (`langgraph dev`) | React chat UI from day one |
| **Config** | Shared `models.py` + root `.env` | Per-service `.env` + `settings.py` (Pydantic) |

**ArXivRAG is more of a real app.** **lca-deepagents is more disciplined about how agent logic is structured.**

---

### What lca-deepagents does better (design features you're likely missing)

#### 1. One assembly point, not routing in `main.py`

In the course, every agent is built the same way:

```python
# python/m1/m1.2_scratch_agent.py
from deepagents import create_deep_agent
from models import model

agent = create_deep_agent(model=model)
```

The capstone still follows that pattern — tools, subagents, skills, memory, and backend all wire through one call:

```python
# python/m5/sales_assistant/agent.py
return create_deep_agent(
    model=strong_model,
    tools=[markdown_to_html, render_pie_chart] + mail_tools,
    system_prompt=SYSTEM_PROMPT,
    subagents=build_subagents(...),
    skills=["/skills"],
    memory=["/AGENTS.md"],
    backend=_backend,
    middleware=[CodeInterpreterMiddleware()],
    name="chinook-sales-assistant",
)
```

In ArXivRAG, orchestration lives in `main.py` as imperative routing:

```python
# agent-service/app/main.py
from app.agents.qa import answer_question, ...
from app.agents.gate import classify_intent
# ... if greeting → canned reply; else → answer_question()
```

Each new capability (relations, gaps, voice) means more `if/else` in `main.py`. The reference doc (`docs/reference/arxiv_rag_multi-agent_f95e9870.plan.md`) describes a LangGraph 5-agent system, but the running code is still a pipeline — that gap is the biggest organizational mismatch.

#### 2. Behavior lives in Markdown, not Python

lca-deepagents separates **what the agent should do** from **how it's wired**:

- `AGENTS.md` — operating manual (roles, rules, delegation)
- `SKILL.md` — task playbooks (quote workflow, newsletter steps)
- `tools/` — executable capabilities
- `agent.py` — assembly only

ArXivRAG keeps behavior in Python modules (`gate.py`, `qa.py`, `summarizer.py`). That works for a pipeline, but it gets harder to iterate on prompts, add specialists, or let non-engineers tune behavior.

#### 3. Real subagent delegation

The course capstone has specialists the main agent coordinates but cannot bypass:

- **chinook-analyst** — only path to SQL
- **inbox-manager** — only path to email
- **genre-researcher** — isolated research context

That maps cleanly to your planned agents (Retrieval, QA, Relation, Gap). Right now ArXivRAG's `agents/` folder is pipeline stages, not delegated specialists.

#### 4. Progressive lesson structure

```
m1.2_scratch_agent.py     → minimal agent
m1.4_scratch_agent_butler → + system prompt
m1.5_scratch_agent_tools  → + custom tools
m1.6_agent_mcp.py         → + MCP
m3.2_scratch_agent_skills → + SKILL.md
m5/sales_assistant/       → full deployed app
```

Each file teaches one concept. ArXivRAG jumped to a full stack early (which is fine for a product), but the Python side grew into one `main.py` + `app/agents/` without that layered progression.

#### 5. Shared model config at one import

```python
from models import model          # fast default
from models import strong_model   # when you need more reasoning
```

ArXivRAG's `settings.py` is solid for env vars, but model selection is scattered across provider factory + settings. A single `models.py` (or re-export from settings) would give you the same swap-one-line ergonomics.

#### 6. Modern Python packaging

lca-deepagents uses `pyproject.toml` + `uv` + lockfile. ArXivRAG uses flat `requirements.txt` with no formal package metadata — harder to reproduce and test consistently.

---

### What ArXivRAG already does well (don't throw this away)

ArXivRAG has real product structure the course repo lacks until module 5:

- **3-tier service boundaries** with typed HTTP contracts
- **Integration tests** (`test/integration/`) across frontend ↔ backend ↔ agent
- **Docker Compose** for multi-service dev
- **RAG engineering** — dual chunking methods, retrieval gates, eval harness, debug endpoints
- **Provider abstraction** (`LLMProvider` / `EmbeddingProvider` protocols)

Those are strengths, not gaps.

---

### Where ArXivRAG feels less organized

1. **Docs vs code mismatch** — `docs/reference/arxiv_rag_multi-agent_f95e9870.plan.md` describes LangGraph + Redis + Langfuse; running code is a linear FastAPI pipeline
2. **Misleading `agents/` folder** — modules are pipeline stages, not autonomous agents
3. **Stray `backend/` folder** at repo root with old `qdrant_data/` (confusing next to `app-backend/` and `agent-service/`)
4. **No formal Python test suite** — `scripts/test_*.py` instead of pytest
5. **Stale/broken references** — e.g. `streamlit_app.py` pointing at missing `ProjectPlan/` paths
6. **Naming inconsistency** — directories are `app-frontend`/`app-backend` but `package.json` may say `frontend`/`backend`

---

### Architecture comparison (diagram)

```
lca-deepagents (agent-centric):
  models.py ──┐
  AGENTS.md ──┼──► create_deep_agent() ──► LangGraph graph
  SKILL.md  ──┤
  tools/    ──┤
  subagents/──┘

ArXivRAG (pipeline-centric):
  React UI → Express backend → FastAPI main.py
                                    ├── gate.py
                                    ├── retriever.py → Qdrant
                                    ├── qa.py
                                    └── summarizer.py
```

---

### Bottom line

lca-deepagents feels more organized because it enforces:

> **One assembly function. Behavior in Markdown. Tools in modules. Specialists as subagents. Config in one place.**

ArXivRAG has the better **product skeleton** (UI, API, tests, Docker, RAG depth), but the **agent architecture** is still a hand-rolled pipeline while docs describe a multi-agent system. Closing that gap — with LangGraph/`create_deep_agent` inside `agent-service` while keeping Express/React layers — is the main design feature to borrow.

---

## Part 2: Tonight's Refactor Plan

### Goal for tonight

**Don't rewrite the whole app.** Keep these contracts unchanged:

- `POST /ask` → `{ answer, sources }`
- `POST /ingest` → same shape
- Express `agent-client.ts` — no changes needed

Refactor **inside** `agent-service/` so routing moves from `main.py` into a single agent graph, while existing pipeline code becomes tools.

---

### Target folder layout

```
agent-service/
├── agent.py                  # NEW — create_deep_agent() assembly (like m5 capstone)
├── models.py                 # NEW — thin wrapper over settings + Ollama
├── AGENTS.md                 # NEW — corpus rules, citation policy, when to refuse
├── langgraph.json            # OPTIONAL tonight — for langgraph dev later
│
├── app/
│   ├── main.py               # THIN — HTTP only, calls graph.invoke()
│   ├── settings.py           # KEEP — pydantic env config
│   │
│   ├── tools/                # RENAME from agents/ (these are @tool functions)
│   │   ├── retrieve.py       # was retriever.py
│   │   ├── retrieve_window.py
│   │   ├── answer.py         # was qa.py (grounded synthesis)
│   │   ├── summarize.py      # was summarizer.py
│   │   └── debug_retrieval.py
│   │
│   ├── pipeline/             # NEW — pure functions the tools wrap (optional split)
│   │   └── gate.py           # move from agents/gate.py
│   │
│   ├── subagents.py          # NEW — relation + gap specialists (stubs OK tonight)
│   ├── skills/               # NEW — task playbooks
│   │   ├── qa/SKILL.md
│   │   ├── relation-map/SKILL.md
│   │   └── gap-analysis/SKILL.md
│   │
│   ├── ingest/               # KEEP as-is
│   ├── providers/            # KEEP as-is
│   ├── evaluation/           # KEEP as-is
│   └── vectorstore.py        # KEEP
│
├── scripts/                  # KEEP — scratch labs (like m1.2, m1.5)
└── pyproject.toml            # NEW — replace requirements.txt (uv)
```

**Delete tonight (if safe):** root `backend/qdrant_data/` — legacy duplicate of `agent-service/qdrant_data/`.

---

### Phase plan (in order)

#### Phase 1 — Setup (~30 min)

```bash
cd C:\Users\visha\Downloads\ArXivRAG\agent-service

# Add deepagents + langgraph (match course versions)
uv init --no-readme  # if no pyproject yet
uv add deepagents langgraph langchain langchain-ollama pydantic-settings fastapi uvicorn python-dotenv
# ... plus your existing deps from requirements.txt
```

Create `models.py`:

```python
# agent-service/models.py
from langchain_ollama import ChatOllama
from app.settings import get_settings

_settings = get_settings()
model = ChatOllama(model=_settings.llm_model, base_url=_settings.ollama_base_url)
```

---

#### Phase 2 — Turn pipeline stages into tools (~45 min)

Wrap existing logic from `qa.py` / `retriever.py` as LangChain tools (pattern from `m1.5_scratch_agent_tools.py`):

```python
# app/tools/answer.py
from langchain_core.tools import tool
from app.agents.qa import answer_question  # import old code first, move later

@tool
def answer_corpus_question(query: str, k: int = 5, arxiv_id: str | None = None) -> str:
    """Answer a question grounded in the indexed arXiv corpus with citations."""
    result = answer_question(query=query, k=k, arxiv_id=arxiv_id)
    return f"{result.answer}\n\nSources: {len(result.sources)} chunks"
```

Do the same for:

- `retrieve_chunks` (debug / tuning)
- `summarize_paper`
- `compare_methods` (eval)

**Key rule:** tools call your existing functions — don't rewrite RAG logic tonight.

---

#### Phase 3 — Create `AGENTS.md` (~20 min)

```markdown
# ArXiv RAG Assistant — Operating Manual

You answer questions about a small seeded corpus of research papers on
retrieval-augmented generation (DPR, RAG, etc.).

## Specialists
- **retrieval-agent** — searches Qdrant; you have no direct retrieval yourself
- **qa-agent** — grounded answers with bracket citations [1], [2]
- **relation-agent** — maps how papers relate (builds-on, contradicts, shares-method)
- **gap-agent** — identifies under-explored areas across the corpus

## Rules
- Never invent citations. Every factual claim must come from retrieved chunks.
- If retrieval score is below threshold, say you don't have enough evidence.
- Greetings get a brief friendly reply — no retrieval needed.
- For cross-paper questions, delegate to relation-agent or gap-agent.
```

---

#### Phase 4 — Build `agent.py` (~45 min)

```python
# agent-service/agent.py
from deepagents import create_deep_agent
from models import model
from app.tools.answer import answer_corpus_question
from app.tools.summarize import summarize_paper_tool
from subagents import build_subagents  # stubs OK tonight

SYSTEM_PROMPT = (
    "You are an arXiv research assistant. Follow your operating manual "
    "and use the matching skill for each task type."
)

graph = create_deep_agent(
    model=model,
    tools=[answer_corpus_question, summarize_paper_tool],
    system_prompt=SYSTEM_PROMPT,
    subagents=build_subagents(),      # add later
    skills=["/skills"],
    memory=["/AGENTS.md"],
    name="arxiv-rag-assistant",
)
```

`subagents.py` — stubs are fine tonight:

```python
# agent-service/subagents.py
def build_subagents():
    return [
        {
            "name": "qa-agent",
            "description": "Grounded Q&A with citations over the paper corpus",
            "system_prompt": "Answer only from retrieved evidence. Include [n] citations.",
            "tools": ["answer_corpus_question"],
        },
        # relation-agent, gap-agent — wire up tomorrow
    ]
```

---

#### Phase 5 — Thin `main.py` (~30 min)

Replace imperative routing with graph invocation:

```python
# app/main.py  — POST /ask becomes:
from agent import graph  # or make_graph() if async

@app.post("/ask")
def ask(request: AskRequest) -> AskResult:
    result = graph.invoke({
        "messages": [{"role": "user", "content": request.query}]
    })
    last = result["messages"][-1].content
    # Parse structured output OR keep a parallel path:
    # For tonight: call answer_question() directly still, but route
    # greetings through the graph. Incremental is fine.
    ...
```

**Pragmatic tonight shortcut:** keep `answer_question()` as the `/ask` implementation, but wire greetings through the graph so you prove the assembly works. Full cutover can be tomorrow.

---

### Old → new file map

| Current | Tonight's action |
|---------|------------------|
| `app/agents/qa.py` | → `app/tools/answer.py` (wrap with `@tool`) |
| `app/agents/retriever.py` | → `app/tools/retrieve.py` |
| `app/agents/gate.py` | → `app/pipeline/gate.py` (agent reads AGENTS.md instead, eventually) |
| `app/agents/summarizer.py` | → `app/tools/summarize.py` |
| `app/main.py` routing logic | → `agent.py` + thin HTTP |
| `scripts/test_ask.py` | Keep as scratch lab (like `m1.2_scratch_agent.py`) |
| `docs/reference/multi-agent plan` | Becomes real once `subagents.py` exists |

---

### What NOT to touch tonight

- `app-frontend/` — no changes
- `app-backend/` / `agent-client.ts` — contracts stay stable
- `docker-compose.dev.yaml` — works as-is
- Dual chunking (Method A vs B) — keep both endpoints; agent can route later
- Relation/gap agents — stubs only; `summary_graph.json` wiring is a follow-up

---

### Tonight checklist

```
[ ] uv + pyproject.toml in agent-service
[ ] models.py (single model import point)
[ ] AGENTS.md written
[ ] skills/qa/SKILL.md (copy steps from qa.py docstring)
[ ] One @tool wrapper around answer_question
[ ] agent.py with create_deep_agent()
[ ] scripts/scratch_agent.py — minimal invoke test (copy m1.2 pattern)
[ ] Delete root backend/ folder if qdrant_data is duplicated
[ ] git commit on a branch: refactor/agent-assembly
```

**Success criterion for tonight:** run `uv run python scripts/scratch_agent.py` and get a cited answer through `create_deep_agent()`, not through `main.py` routing.

---

### Tomorrow (follow-up session)

1. Wire `relation-agent` to `summary_graph.json` + `build_summary_graph.py`
2. Move Gate 1/2 logic into agent behavior (`AGENTS.md` + tool refusal)
3. `POST /ask` fully through graph; parse `AskResult` from tool calls
4. Add `langgraph.json` for `langgraph dev` (optional HTTP deploy like m5)
5. pytest suite replacing `scripts/test_*.py`

---

### Borrow-from-lca-deepagents summary table

| Borrow from lca-deepagents | Apply in ArXivRAG as |
|---|---|
| `create_deep_agent()` assembly | Replace `main.py` routing with a LangGraph graph |
| `AGENTS.md` | `agent-service/AGENTS.md` — corpus scope, citation rules, when to refuse |
| `SKILL.md` playbooks | `/skills/qa.md`, `/skills/relation-map.md`, `/skills/gap-analysis.md` |
| `subagents.py` | `relation-agent`, `gap-agent`, `retrieval-agent` as delegated specialists |
| `models.py` | Thin wrapper over your `settings.py` + provider factory |
| `tools/` separation | Move retrieval, summarizer, graph builder into `@tool` functions |
| `pyproject.toml` + `uv` | Replace `requirements.txt` in `agent-service/` |
| Lesson progression | Keep `scripts/` as scratch labs; capstone = `agent-service/agent.py` |

---

### Practical migration path (full)

1. **Keep** your 3-service split (frontend / backend / agent-service) — that's the right product shape
2. **Refactor** `agent-service/app/main.py` → thin HTTP layer that calls a single `graph.invoke()`
3. **Rename** `app/agents/` pipeline modules → `app/tools/` or `app/pipeline/`
4. **Add** `agent-service/agent.py` with `create_deep_agent()` + subagents for QA, relations, gaps
5. **Move** prompts and routing rules into `AGENTS.md` + `skills/`
6. **Delete** the stray root `backend/` folder and align docs with reality

---

### Start here tonight

Open ArXivRAG and begin with **Phase 1 + a scratch script** — mirrors `lca-deepagents/python/m1/m1.2_scratch_agent.py`:

```python
# scripts/scratch_agent.py
from deepagents import create_deep_agent
from models import model

agent = create_deep_agent(model=model)

result = agent.invoke({
    "messages": [{"role": "user", "content": "What is DPR?"}]
})

print(result["messages"][-1].content)
```

Once that runs, proceed to tool wrappers and `AGENTS.md`.

---

*Generated from lca-deepagents course session. Source project: `C:\Users\visha\lca-deepagents`. Target project: `C:\Users\visha\Downloads\ArXivRAG`.*
