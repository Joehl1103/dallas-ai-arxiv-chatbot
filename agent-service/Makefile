dev:
	python3 -m venv .venv && cp .env.example .env &&  uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Hermetic pytest suite (no Ollama / Qdrant): gates, /ask flows, /papers.
test:
	python3 -m pytest -q
