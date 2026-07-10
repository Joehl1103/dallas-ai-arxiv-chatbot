from __future__ import annotations



"""

Question-answer synthesis over retrieved context chunks.



Pipeline (with gates):

    Gate 1 (main.py + gate.py): greeting / chit-chat → canned reply, no retrieval.

    Gate 2 (this module):       top retrieval score too low → refuse before LLM call.

    Otherwise:                  retrieve k chunks → grounded prompt → LLM → citations.



Input:

    query, k, optional arxiv_id filter

Output:

    AskResult(answer, sources) — sources mirror [1], [2], … in the prompt.



Thresholds (settings.py, tunable via .env):

    min_retrieval_score  default 0.50 — below this, question is out-of-corpus.

    gray_zone_upper      default 0.60 — scores in [0.50, 0.60) are weak matches;

                         we refuse rather than let the LLM answer from vague context.

"""



from pydantic import BaseModel



from app.agents.retriever import RetrievedChunk, retrieve_chunks

from app.agents.retriever_sentence_window import retrieve_sentence_window_chunks

from app.providers.factory import get_llm

from app.settings import get_settings





class SourceCitation(BaseModel):

    """One retrieved chunk exposed to the client for UI citation chips."""

    n: int

    chunk_id: str

    score: float

    title: str

    arxiv_id: str

    section: str

    chunk_index: int

    text: str





class AskResult(BaseModel):

    answer: str

    sources: list[SourceCitation]





# Fixed refusal text — returned without an LLM call when Gate 2 blocks.

_OUT_OF_CORPUS_ANSWER = (

    "That question doesn't seem to be covered by the papers in your "

    "library, so I won't guess. I can answer questions about dense "

    "retrieval, RAG, and the other papers you've uploaded."

)



# Weak match: retrieval found something, but not confidently on-topic

# (e.g. "How do transformers work?" ~0.53 in a RAG-only library).

_GRAY_ZONE_ANSWER = (

    "I found only a weak match in your paper library for that question, "

    "so I won't answer from general knowledge. Try rephrasing, naming a "

    "specific paper, or asking about dense retrieval, RAG, or your indexed topics."

)





def _gate_retrieval_score(score: float, min_score: float, gray_upper: float) -> AskResult | None:

    """

    Gate 2: score-based guard before the LLM.



    Uses only the top chunk score — cheap and conservative.

    Returns an AskResult to short-circuit, or None if the score is high enough.



    Bands (defaults):

        score < 0.50          → out-of-corpus refusal

        0.50 <= score < 0.60  → gray-zone refusal

        score >= 0.60         → proceed to grounded generation

    """

    if score < min_score:
        return AskResult(answer=_OUT_OF_CORPUS_ANSWER, sources=[])
    if score < gray_upper:
        return AskResult(answer=_GRAY_ZONE_ANSWER, sources=[])
    return None





def answer_question(query: str, k: int = 5, arxiv_id: str | None = None) -> AskResult:

    """

    Method A ask flow over the section-chunk `papers` collection.



    Example:

        result = answer_question("How is DPR trained?", k=5, arxiv_id="2004.04906")

    """

    chunks = retrieve_chunks(query=query, k=k, arxiv_id=arxiv_id)

    if not chunks:

        return AskResult(

            answer="I could not find relevant context in the indexed papers.",

            sources=[],

        )



    settings = get_settings()
    blocked = _gate_retrieval_score(
        chunks[0].score,
        min_score=settings.min_retrieval_score,
        gray_upper=settings.gray_zone_upper,
    )

    if blocked is not None:

        return blocked



    prompt = _build_grounded_prompt(query=query, chunks=chunks)

    answer = get_llm().generate(prompt)

    if not answer:

        answer = "I could not generate an answer from the retrieved context."

    return AskResult(answer=answer, sources=_build_sources(chunks))





def answer_question_sentence_window(

    query: str,

    k: int = 5,

    arxiv_id: str | None = None,

) -> AskResult:

    """

    Method B ask flow over the sentence-window collection.



    Same Gate 2 logic as Method A; only the retriever / chunk granularity differs.

    """

    chunks = retrieve_sentence_window_chunks(query=query, k=k, arxiv_id=arxiv_id)

    if not chunks:

        return AskResult(

            answer="I could not find relevant context in the indexed papers.",

            sources=[],

        )



    settings = get_settings()
    blocked = _gate_retrieval_score(
        chunks[0].score,
        min_score=settings.min_retrieval_score_b,
        gray_upper=settings.gray_zone_upper_b,
    )

    if blocked is not None:

        return blocked



    prompt = _build_grounded_prompt(query=query, chunks=chunks)

    answer = get_llm().generate(prompt)

    if not answer:

        answer = "I could not generate an answer from the retrieved context."

    return AskResult(answer=answer, sources=_build_sources(chunks))





def _build_grounded_prompt(query: str, chunks: list[RetrievedChunk]) -> str:

    """

    Numbered context blocks so the LLM can cite [1], [2], … and we can map

    those indices back to SourceCitation.n in the API response.

    """

    context_blocks = []

    for idx, chunk in enumerate(chunks, start=1):

        context_blocks.append(

            f"[{idx}] title={chunk.title}; arxiv_id={chunk.arxiv_id}; "

            f"section={chunk.section}; chunk_index={chunk.chunk_index}\n{chunk.text}"

        )



    context = "\n\n".join(context_blocks)

    return (

        "You are answering questions about research papers.\n"

        "Use only the context below. If context is insufficient, say so explicitly.\n"

        "Cite every key claim with bracket citations like [1], [2].\n"

        "Do not fabricate details beyond provided context.\n\n"

        f"Question:\n{query}\n\n"

        f"Context:\n{context}\n\n"

        "Answer:"

    )





def _build_sources(chunks: list[RetrievedChunk]) -> list[SourceCitation]:

    """Align response citations with prompt block numbers ([1] → n=1, etc.)."""

    sources: list[SourceCitation] = []

    for idx, chunk in enumerate(chunks, start=1):

        sources.append(

            SourceCitation(

                n=idx,

                chunk_id=chunk.chunk_id,

                score=chunk.score,

                title=chunk.title,

                arxiv_id=chunk.arxiv_id,

                section=chunk.section,

                chunk_index=chunk.chunk_index,

                text=chunk.text,

            )

        )

    return sources


