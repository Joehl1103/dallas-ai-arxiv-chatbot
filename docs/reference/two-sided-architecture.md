# Two-Sided Architecture — ArXiv RAG Multi-Agent

> **v1 scope note.** The diagram below is the **target state**. v1 is narrower —
> see [`v1-scope-and-contract.md`](./v1-scope-and-contract.md) and the
> [v1 diagram](#the-v1-slice-what-we-build-first) further down: retrieval→QA
> only (no relation/gap agents, no graph DB), `/ask` grounded on explicit
> `document_ids`, plus `/ingest` (a user action) and `/evaluate`.

One full-stack application and one LLM engine, communicating only over an HTTP/JSON contract.

```mermaid
flowchart TB
  subgraph APP["FULL-STACK APPLICATION — yours"]
    direction TB
    FE["Next.js frontend<br/>chat · graph · dashboards"]
    BE["Your backend API — the orchestrator<br/>auth · sessions · history · usage"]
    PG[("Postgres<br/>users · sessions · messages · usage")]
    FE -->|one request| BE
    BE -->|SQL| PG
  end

  subgraph LLM["LLM ENGINE — partner's"]
    direction TB
    FA["FastAPI service — front door<br/>stateless about your users"]
    AG["LangGraph multi-agent<br/>router · retrieval · QA · relation · gap"]
    QD[("Qdrant<br/>vectors")]
    RD[("Redis<br/>cache")]
    OL[("Ollama<br/>models")]
    LF[("Langfuse<br/>traces")]
    FA --> AG
    AG --> QD
    AG --> RD
    AG --> OL
    AG --> LF
  end

  BE ==>|"POST /ask {query, history, user_id} — HTTP/JSON contract"| FA

  classDef appNode fill:#C0DD97,stroke:#3B6D11,color:#173404;
  classDef beNode fill:#97C459,stroke:#27500A,color:#173404;
  classDef dbNode fill:#FAC775,stroke:#854F0B,color:#412402;
  classDef llmFront fill:#CECBF6,stroke:#3C3489,color:#26215C;
  classDef agNode fill:#AFA9EC,stroke:#3C3489,color:#26215C;
  classDef infraNode fill:#B5D4F4,stroke:#0C447C,color:#042C53;

  class FE appNode;
  class BE beNode;
  class PG dbNode;
  class FA llmFront;
  class AG agNode;
  class QD,RD,OL,LF infraNode;

  style APP fill:#EAF3DE,stroke:#3B6D11,stroke-width:2px,color:#173404;
  style LLM fill:#EEEDFE,stroke:#534AB7,stroke-width:2px,color:#26215C;
  linkStyle 6 stroke:#A32D2D,stroke-width:2.5px;
```

## Reading the diagram

- **Green container (top)** = your full-stack application. You own the frontend, the orchestrating backend, and Postgres.
- **Purple container (bottom)** = the LLM engine. Your partner owns FastAPI and everything behind it.
- **The thick red link** = the `POST /ask` call. It carries `{query, history, user_id}` and is the only thing crossing the contract boundary.

## The orchestration sequence (inside one `/chat` request)

1. Check auth + plan — Postgres (~1ms)
2. Load history — Postgres (~5ms)
3. `POST /ask` — FastAPI (2–30s)
4. Save message + usage — Postgres (~5ms)
5. Return to frontend

Steps 1–2 can run in parallel (no dependency between them). The LLM call always comes after — it needs the history.

## The recursive insight

Whether something is "an API" or "a service" depends on whose perspective you take. Your backend sees FastAPI as a service. FastAPI sees Qdrant as a service. Every service is an orchestrator to what's below it and a service to what's above it.

## The v1 slice — what we build first

v1 collapses the target state to three components — **ingest, ask, evaluate** —
and drops the relation/gap agents, the graph DB, voice, and the usage API. The
contract boundary is unchanged; there is just less behind it. See
[`v1-scope-and-contract.md`](./v1-scope-and-contract.md) for the full contract.

```mermaid
flowchart TB
  subgraph APP["FULL-STACK APPLICATION — yours"]
    direction TB
    FE["Frontend<br/>upload · doc-select · chat · eval view"]
    BE["Your backend API<br/>sessions · history · doc metadata"]
    PG[("Postgres<br/>sessions · messages · doc refs")]
    FE -->|one request| BE
    BE -->|SQL| PG
  end

  subgraph LLM["LLM ENGINE — partner's (v1)"]
    direction TB
    FA["FastAPI service — front door"]
    IN["Ingest<br/>PDF → chunk → embed → id"]
    RQ["Retrieval → QA<br/>grounded, cited"]
    EV["Evaluate<br/>groundedness · relevance · correctness"]
    QD[("Qdrant<br/>vectors")]
    OL[("Ollama<br/>models")]
    FA --> IN --> QD
    FA --> RQ --> QD
    RQ --> OL
    IN --> OL
    FA --> EV
  end

  BE ==>|"POST /ingest {files} → {document_id...}"| FA
  BE ==>|"POST /ask {query, document_ids, history}"| FA
  BE ==>|"POST /evaluate {sample|compare}"| FA

  classDef appNode fill:#C0DD97,stroke:#3B6D11,color:#173404;
  classDef beNode fill:#97C459,stroke:#27500A,color:#173404;
  classDef dbNode fill:#FAC775,stroke:#854F0B,color:#412402;
  classDef llmFront fill:#CECBF6,stroke:#3C3489,color:#26215C;
  classDef agNode fill:#AFA9EC,stroke:#3C3489,color:#26215C;
  classDef infraNode fill:#B5D4F4,stroke:#0C447C,color:#042C53;

  class FE appNode;
  class BE beNode;
  class PG dbNode;
  class FA llmFront;
  class IN,RQ,EV agNode;
  class QD,OL infraNode;

  style APP fill:#EAF3DE,stroke:#3B6D11,stroke-width:2px,color:#173404;
  style LLM fill:#EEEDFE,stroke:#534AB7,stroke-width:2px,color:#26215C;
  linkStyle 9 stroke:#A32D2D,stroke-width:2.5px;
  linkStyle 10 stroke:#A32D2D,stroke-width:2.5px;
  linkStyle 11 stroke:#A32D2D,stroke-width:2.5px;
```

What's deferred behind the same door: the LangGraph router, the relation and gap
agents, Neo4j, Redis semantic cache, Langfuse-backed dashboards, and voice. They
slot back in against this contract when v1's core loop is proven.
