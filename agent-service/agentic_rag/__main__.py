"""Run standalone agentic server: python -m agentic_rag (from agent-service/)."""

import os

import uvicorn

PORT = int(os.environ.get("AGENTIC_RAG_PORT", "8001"))

if __name__ == "__main__":
    uvicorn.run(
        "agentic_rag.server:app",
        host="0.0.0.0",
        port=PORT,
        reload=True,
    )
