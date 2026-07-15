# Backend Quickstart

## 1) Create environment

```powershell
cd agent-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 2) Configure settings

```powershell
Copy-Item .env.example .env
```

Edit `.env` if you want different Ollama models.

## 3) Ensure Ollama models exist

```powershell
ollama pull qwen2.5:7b
ollama pull nomic-embed-text
```

## 4) Run API

```powershell
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

`POST /ask` is agentic: it routes through a Deep Agent graph
(`agentic_rag/agent.py`, invoked via `agentic_rag/invoke.py`) that decides
when to call the corpus RAG tool, rather than calling the retrieval
pipeline directly. See `agentic_rag/README.md` for how that graph is put
together. `POST /ask/sentence-window` is unchanged — it still calls the
linear pipeline directly (Method B, for comparison against Method A).

`POST /ingest` dual-indexes **Method A** (section chunks → `papers`) then
**Method B** (sentence-window → `papers_sentence_window`) for the same
arXiv IDs. First run is slower (~2–3× Method A alone) because Method B
embeds many more sentences. Use `POST /ingest/sentence-window` only when
you need to re-index Method B alone.

## 5) Test health endpoint

Open:

- `http://localhost:8000/health`
- `http://localhost:8000/docs`

Or via PowerShell:

```powershell
Invoke-RestMethod http://localhost:8000/health
```

## Optional: Streamlit test UI

In another terminal:

```powershell
cd agent-service
streamlit run streamlit_app.py
```

Then open the URL shown by Streamlit and use:
- **Ingest IDs** to load one or more papers
- **Ask** to test question answering with citations

## Optional: Metrics dashboard

With the API running on port 8000, start the live metrics dashboard:

```powershell
cd agent-service
streamlit run metrics_dashboard.py
```

Shows request latency, cache hit rate, CPU/RAM/GPU, and corpus analytics
(`GET /analytics/usage`, `GET /analytics/corpus`).

## Agentic RAG (agentic_rag/)

`POST /ask` on port 8000 is the Deep Agent graph — there is no separate
standalone server anymore. `deepagents`, `langchain`, `langchain-ollama`,
and `langchain-core` are installed as part of `requirements.txt` (step 1
above); no extra install step is needed. See `agentic_rag/README.md` for
how the graph, tools, and skills are assembled.
