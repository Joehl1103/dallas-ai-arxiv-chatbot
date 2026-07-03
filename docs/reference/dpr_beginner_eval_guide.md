# DPR Beginner Evaluation Guide (One Paper)

Use this guide when testing `2004.04906` so you can score answers confidently even if you are new to the paper.

## What to look for first

1. **Did the answer respond to the question directly?**
2. **Did it cite relevant parts of the paper?**
3. **Did it avoid random author/reference lists?**

If the answer drifts into unrelated references, mark it as a retrieval failure.

## Fast scoring (per question)

- **Correctness (0-2)**  
  - 2 = factually right  
  - 1 = partially right  
  - 0 = wrong/off-topic

- **Groundedness (0-2)**  
  - 2 = citations clearly support answer  
  - 1 = weak/indirect support  
  - 0 = citations irrelevant or missing

- **Completeness (0-2)**  
  - 2 = all parts answered  
  - 1 = some parts answered  
  - 0 = mostly missing

## Common failure signs

- Mentions references/authors when asked a direct definition ("What does DPR stand for?")
- Gives generic RAG explanation without DPR-specific evidence
- Cites appendix/references for a methods question

## Recommended test flow

1. Ingest only one paper (`2004.04906`)
2. Run one question in visual A/B compare
3. Score using rubric
4. Record failure reason in notes:
   - retrieval miss
   - irrelevant citation
   - unsupported generation
   - incomplete answer

This keeps evaluation clear and repeatable.
