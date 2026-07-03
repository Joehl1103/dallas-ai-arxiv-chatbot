# docs/

This repo currently ships only the chatbot UI (`frontend/`). This directory holds supporting reference material and the implementation spec/plan.

## docs/reference/

Holds the full two-sided application material as reference for the deferred backend:

| File | Description |
|---|---|
| `v1-scope-and-contract.md` | **Start here.** The locked v1 scope (ingest, ask, evaluate) and the v1 API contract. Narrows the two docs below to what we build first. |
| `two-sided-architecture.md` | System architecture for the complete two-sided app (frontend + multi-agent backend); includes the v1 slice diagram |
| `application-developer-role.md` | Application developer role guide for building on top of the LLM engine |
| `arxiv_rag_multi-agent_f95e9870.plan.md` | Original ArXiv RAG multi-agent plan |
| `arxiv-rag-chat.bundle.html` | Original design bundle (self-contained HTML with the full `arxiv.chat` UI design) |
| `design/` | Un-bundled design source (`arxiv-rag-chat.source.html`) and screenshots (`chat.png`, `01-dark.png`) |

## docs/superpowers/

Holds the implementation spec and plan produced during frontend development:

| Directory | Description |
|---|---|
| `specs/` | Design spec for the chatbot UI |
| `plans/` | Implementation plan, including the "Future State — Deferred Components" section that lists everything not yet built |
