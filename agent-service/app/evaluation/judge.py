from __future__ import annotations

"""LLM-as-judge metrics for RAG evaluation (0-1 scale)."""

from app.evaluation.llm_stats import generate_with_tokens, parse_score


def judge_groundedness(question: str, answer: str, contexts: list[str]) -> tuple[float, int]:
    """Score whether the answer is supported by retrieved context."""
    context_block = "\n\n".join(f"[{i}] {text}" for i, text in enumerate(contexts, start=1))
    prompt = (
        "You are evaluating RAG answer quality.\n"
        "Score GROUNDEDNESS from 0.0 to 1.0:\n"
        "- 1.0 = every claim in the answer is supported by the context\n"
        "- 0.0 = answer contains unsupported or fabricated claims\n"
        "Respond on the LAST line with ONLY one number between 0.0 and 1.0.\n\n"
        f"Question:\n{question}\n\n"
        f"Context:\n{context_block}\n\n"
        f"Answer:\n{answer}\n\n"
        "Groundedness score:"
    )
    raw, tokens = generate_with_tokens(prompt)
    return parse_score(raw), tokens


def judge_context_relevance(question: str, contexts: list[str]) -> tuple[float, int]:
    """Score whether retrieved context is relevant to the question."""
    context_block = "\n\n".join(f"[{i}] {text}" for i, text in enumerate(contexts, start=1))
    prompt = (
        "You are evaluating RAG retrieval quality.\n"
        "Score CONTEXT RELEVANCE from 0.0 to 1.0:\n"
        "- 1.0 = context contains information needed to answer the question\n"
        "- 0.0 = context is mostly irrelevant to the question\n"
        "Respond on the LAST line with ONLY one number between 0.0 and 1.0.\n\n"
        f"Question:\n{question}\n\n"
        f"Context:\n{context_block}\n\n"
        "Context relevance score:"
    )
    raw, tokens = generate_with_tokens(prompt)
    return parse_score(raw), tokens


def judge_answer_relevance(question: str, answer: str) -> tuple[float, int]:
    """Score whether the answer addresses the question."""
    prompt = (
        "You are evaluating RAG answer quality.\n"
        "Score ANSWER RELEVANCE from 0.0 to 1.0:\n"
        "- 1.0 = answer directly addresses the question\n"
        "- 0.0 = answer misses the question or is off-topic\n"
        "Respond on the LAST line with ONLY one number between 0.0 and 1.0.\n\n"
        f"Question:\n{question}\n\n"
        f"Answer:\n{answer}\n\n"
        "Answer relevance score:"
    )
    raw, tokens = generate_with_tokens(prompt)
    return parse_score(raw), tokens
