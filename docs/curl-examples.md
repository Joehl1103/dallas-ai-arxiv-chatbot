# API smoke-test curl commands

Assumes default ports: backend `:3001`, agent service `:8000`.
Run `ollama serve` and ingest the corpus once before testing `/ask`-style endpoints.

## app-backend (`:3001`)

```bash
# Health check
curl -s http://localhost:3001/health

# Chat — forwards to agent /ask, persists the exchange
curl -s -X POST http://localhost:3001/api/chat \
  -H 'Content-Type: application/json' \
  -d '{"query": "What problem does this paper solve?", "user_id": "test-user"}'

# Ingest — proxies to agent /ingest; empty body uses the agent's default paper set
curl -s -X POST http://localhost:3001/api/ingest \
  -H 'Content-Type: application/json' \
  -d '{}'

# Ingest — explicit arxiv_ids + force re-index
curl -s -X POST http://localhost:3001/api/ingest \
  -H 'Content-Type: application/json' \
  -d '{"arxiv_ids": ["2004.04906", "2005.11401"], "force": true}'
```

## agent-service (`:8000`)

```bash
# Health check + active model settings
curl -s http://localhost:8000/health

# Ingest (Method A — section-based)
curl -s -X POST http://localhost:8000/ingest \
  -H 'Content-Type: application/json' \
  -d '{"arxiv_ids": ["2004.04906", "2005.11401"], "force": false}'

# Ingest with no body — falls back to DEFAULT_ARXIV_IDS
curl -s -X POST http://localhost:8000/ingest

# List indexed papers
curl -s http://localhost:8000/papers

# Ask — agentic RAG via Deep Agent graph
curl -s -X POST http://localhost:8000/ask \
  -H 'Content-Type: application/json' \
  -d '{"query": "What problem does this paper solve?", "k": 5, "arxiv_id": "2004.04906"}'

# Ingest (Method B — sentence-window)
curl -s -X POST http://localhost:8000/ingest/sentence-window \
  -H 'Content-Type: application/json' \
  -d '{"arxiv_ids": ["2004.04906"], "force": false}'

# Ask (Method B — sentence-window, linear pipeline, no agent graph)
curl -s -X POST http://localhost:8000/ask/sentence-window \
  -H 'Content-Type: application/json' \
  -d '{"query": "What problem does this paper solve?", "k": 5, "arxiv_id": "2004.04906"}'

# Debug: raw retrieval scores, no LLM call
curl -s -X POST http://localhost:8000/debug/retrieval-score \
  -H 'Content-Type: application/json' \
  -d '{"query": "best pizza near me", "k": 5, "method": "sentence-window"}'

# Evaluate: Method A vs Method B comparison
curl -s -X POST http://localhost:8000/evaluate/compare \
  -H 'Content-Type: application/json' \
  -d '{"arxiv_id": "2004.04906", "k": 5, "max_questions": 10, "cost_per_1k_tokens_usd": 0}'

# Paper summary (5-field structured summary, cached after first call)
curl -s -X POST http://localhost:8000/summary \
  -H 'Content-Type: application/json' \
  -d '{"arxiv_id": "2004.04906", "k": 4, "force_refresh": false}'

# Corpus-level analytics (no LLM)
curl -s http://localhost:8000/analytics/corpus

# Usage/ops analytics (request metrics + system/GPU snapshot)
curl -s http://localhost:8000/analytics/usage
```
