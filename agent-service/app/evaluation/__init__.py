"""RAG evaluation: LLM-as-judge metrics and Method A/B comparison."""

from app.evaluation.compare import CompareEvalResult, run_method_comparison

__all__ = ["CompareEvalResult", "run_method_comparison"]
