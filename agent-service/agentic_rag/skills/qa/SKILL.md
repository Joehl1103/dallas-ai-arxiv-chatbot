# Q&A over the paper corpus

## When to use

User asks what a paper says, how methods compare, or what problem a paper solves.

## Steps

1. Call `answer_corpus_question` with a **retrieval-optimized** `query` (keywords the paper
   would use: method names, loss, positives/negatives, section topics) — not only the
   user's casual phrasing.
2. Pass `arxiv_id` only when the user clearly specifies one — do not invent IDs.
3. Return the tool's grounded answer; do not invent details the tool omitted.
4. Do not answer from general knowledge when the tool is available.
