# agent-service architecture — high level & information flow

Models: **embed** `nomic-embed-text` · **answer** `qwen2.5:7b` · **LLM-as-a-judge** `llama3.1:8b`

## High-level (agentic chat is the center)

```mermaid
flowchart TB
  UI[Chat UI] --> BE[app-backend]
  BE -->|POST /ask| Gate1[Gate1 greeting]
  Gate1 -->|research| DeepAgent[Deep Agent arxiv-rag-assistant]
  DeepAgent -->|tool call| Tool[answer_corpus_question]
  Tool --> NaiveRAG[Naive RAG embed retrieve Gate2 generate]
  NaiveRAG -->|ToolMessage AskResult| DeepAgent
  DeepAgent -->|parse or 502| Reply[answer plus sources]

  BE -->|POST /ingest| Dual[Dual ingest]
  Dual --> QA[(Qdrant papers)]
  Dual --> QB[(Qdrant sentence_window)]
  Tool --> QA

  Script[compare_ask_paths offline] --> Judge[LLM-as-a-judge]
  Sum[POST /summary] --> SumStore[(SQLite summary store)]
  Corpus[GET /corpus] --> MetaMemo[(In-memory arXiv metadata)]
```

## Low-level: production ask (agentic tool loop)

```mermaid
sequenceDiagram
  participant U as User
  participant B as Backend
  participant A as ask_via_graph
  participant G as Deep Agent
  participant T as answer_corpus_question
  participant E as nomic-embed-text
  participant Q as Qdrant papers
  participant L as qwen2.5:7b

  U->>B: chat query
  B->>A: POST /ask
  A->>A: Gate 1 greeting?
  A->>G: graph.invoke messages
  G->>G: decide call tool?
  G->>T: answer_corpus_question
  T->>E: embed query
  E->>Q: vector search
  Q-->>T: top-k chunks
  T->>T: Gate 2 score check
  alt score too low
    T-->>G: refusal AskResult
  else ok
    T->>L: grounded prompt
    L-->>T: answer
    T-->>G: ToolMessage AskResult JSON
  end
  G-->>A: messages with tool result
  A-->>B: AskResult or 502 if tool skipped
  B-->>U: chat response
```

## Low-level: demo suite + LLM-as-a-judge

```mermaid
sequenceDiagram
  participant S as compare_ask_paths
  participant A as Naive RAG
  participant B as Sentence-window
  participant L as qwen2.5:7b
  participant J as llama3.1:8b judge

  S->>A: answer_question(query)
  A->>L: generate
  L-->>S: answer_A + sources_A
  S->>B: answer_question_sentence_window(query)
  B->>L: generate
  L-->>S: answer_B + sources_B
  S->>J: judge(question, contexts_A, answer_A)
  J-->>S: G,C,A for A
  S->>J: judge(question, contexts_B, answer_B)
  J-->>S: G,C,A for B
  S->>S: winner = higher sum
```

## Stores (what is persisted vs always recomputed)

| Path | Behavior | Mechanism |
|------|----------|-----------|
| `POST /summary` | Persist once, later DB read | SQLite `summary_store.db` |
| `GET /corpus` metadata | In-memory reuse per process | Avoids re-hitting arXiv Atom for same id |
| `POST /ask` answers | Always recompute | Agent → tool → retrieve + regenerate |
| Demo A/B + judge | Always recompute | Fresh runs for honest scores |

## PPT HTML

Open [demo-ab-unified.html](demo-ab-unified.html) (**ArXivRAG Core — Architecture · Stats · Examples · Learnings**) — architecture slides 03–04 show the Deep Agent tool loop (already built). Side paths (ingest, summary store, offline eval) are supporting surfaces today and candidate **tools** for a richer agent toolbox tomorrow.
