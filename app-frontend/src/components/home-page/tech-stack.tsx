// home-page/tech-stack.tsx
//
// Replaces the mockup's "[PLACEHOLDER]" summary + "Placeholder 1..4" chips
// (see issue #61 AC) with a real one-line description of the stack and the
// actual technology chips, drawn from CLAUDE.md's architecture section:
// Ollama (local LLM + embeddings), an embedded Qdrant vector store, a
// FastAPI agent service running a Deep Agent retrieval/QA graph, an Express
// orchestrator, and a React/Vite frontend.

// Chip labels, in the exact order and names specified by issue #61's AC.
const TECH_STACK_CHIPS = [
  "Ollama",
  "Qdrant",
  "FastAPI",
  "Deep Agent",
  "React/Vite",
  "Express",
];

export default function TechStack() {
  return (
    <div className="mt-13 flex max-w-[540px] flex-col items-center gap-3.5">
      <div className="font-mono text-[11px] font-medium tracking-[0.14em] text-muted-foreground/70 uppercase">
        Tech stack
      </div>

      <p className="text-[13.5px] leading-[1.6] text-muted-foreground text-pretty">
        Ollama runs the local LLM and embeddings, an embedded Qdrant store
        handles retrieval, and a FastAPI agent service orchestrates a Deep
        Agent graph that decides when to search the corpus — fronted by an
        Express API and a React/Vite chat UI.
      </p>

      <div className="flex flex-wrap justify-center gap-2">
        {TECH_STACK_CHIPS.map((chip) => (
          <span
            key={chip}
            className="rounded-lg border border-border bg-muted px-2.5 py-1 font-mono text-xs font-medium text-foreground/90"
          >
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}
