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

## Optional: Agentic RAG experiment (port 8001)

Standalone Deep Agent prototype — separate from production `app/main.py`.
See `agentic_rag/README.md` for setup. Quick start:

```powershell
cd agent-service
pip install -r agentic_rag\requirements-agentic.txt
python -m agentic_rag
```

Swagger: http://localhost:8001/docs
