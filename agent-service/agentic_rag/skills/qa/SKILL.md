# Q&A over the paper corpus

## When to use

User asks what a paper says, how methods compare, or what problem a paper solves.

## Steps

1. Call `answer_corpus_question` with the user's question verbatim (or a clear restatement).
2. Return the answer; mention how many sources were retrieved if useful.
3. Do not answer from general knowledge when the tool is available.
