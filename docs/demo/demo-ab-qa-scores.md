# Naive RAG vs Sentence-retrieval window\n\n## Cross-paper questions?\n\n**Yes.**\n- **D1** — compares DPR and RAG; retrieval hit **both** papers.\n- **D2** — written as cross-paper; this run’s top chunks were mostly **DPR** only.\n- D3, D4, E1 = DPR only · E3 = RAG only.\n\n## Models\n- Embed: nomic-embed-text\n- Answer: qwen2.5:7b\n- Judge: llama3.1:8b\n\n## D1 (broad) [CROSS-PAPER] — Naive RAG\n\n**Question:** Compare how DPR and RAG approach open-domain question answering across problem statement, retrieval, and reported results.\n\n**Naive RAG papers:** RAG (Retrieval-Augmented Generation) (2005.11401), DPR (Dense Passage Retrieval) (2004.04906)\n\n**Sentence-retrieval window papers:** RAG (Retrieval-Augmented Generation) (2005.11401), DPR (Dense Passage Retrieval) (2004.04906)\n\n### Naive RAG\n\n### Problem Statement

Both DPR [3] and RAG [1] address the task of open-domain question answering (QA). The key difference lies in their approaches to addressing this problem:

- **RAG** [1]: Treats questions and answers as input-output text pairs, training by directly minimizing the negative log-likelihood of answers. It aims to generate answers using a combination of retrieval and generation components.
- **DPR** [3]: Focuses on dense passage retrieval for open-domain QA, where a context retriever selects relevant passages from large document collections based on dense vector representations.

### Retrieval

The retrieval strategies employed by DPR and RAG are different:

- **DPR** [3]: Uses dense passage retrieval with dual-encoder models to select relevant documents. It leverages dense vector representations for efficient keyword matching.
- **RAG** [1]: Initializes its retriever using DPR's retriever, which is based on BERT-based cross-encoders and re-rankers. However, RAG demonstrates that neither a re-ranker nor an extractive reader are necessary for state-of-the-art performance.

### Reported Results

In terms of reported results:

- **RAG** [1]: Sets new state-of-the-art (SOTA) performance on four open-domain QA tasks without the need for specialized pre-training techniques like "salient span masking."
- **DPR** [3, 5]: While DPR shows strong performance in retrieval, its approach to generating answers relies more on extractive readers or re-rankers.

### Comparison

- **Combination of Retrieval and Generation**: RAG combines the strengths of both closed-book (parametric only) approaches and open-book retrieval-based systems. It leverages dense passage retrieval but integrates generation capabilities to produce complete, contextually appropriate answers.
  
- **Simplicity vs. Complexity**: DPR relies on dense vector representations for efficient keyword matching, whereas RAG offers a simpler framework by combining direct answer generation with effective retrieval.

In summary, while both DPR and RAG tackle open-domain QA through different strategies, RAG demonstrates superior performance by integrating generation into the retrieval process, making it a more comprehensive solution.\n\n### Sentence-retrieval window\n\n### Problem Statement

Both DPR [2] and RAG [1, 3] address open-domain question answering (QA), but they approach the problem in different ways. Specifically, DPR focuses on dense passage retrieval for QA, while RAG combines generation flexibility with retrieval-based approaches to handle knowledge-intensive tasks like Jeopardy question generation [1].

### Retrieval

- **DPR**: DPR uses a BERT-based "cross-encoder" to re-rank documents and an extractive reader [3]. It leverages dense passage retrieval supervision on datasets such as Natural Questions and TriviaQA. The method relies on a complex dual-encoder framework that involves both ranking and extracting relevant passages.
  
- **RAG**: RAG starts by initializing its retriever using DPR's retriever, indicating that it benefits from pre-existing dense retrieval capabilities [3]. However, unlike DPR which uses a re-ranker and extractive reader for final answers, RAG shows promising results without these components. This suggests that simpler or less resource-intensive methods might be sufficient for achieving state-of-the-art performance in open-domain QA.

### Reported Results

- **DPR**: The paper [2] reports improved retrieval performance leading to new state-of-the-art results on multiple open-domain question answering benchmarks. However, it emphasizes the critical ingredients needed for successful dense retriever training and highlights that more complex model frameworks or similarity functions may not add significant value.
  
- **RAG**: RAG demonstrates strong performance in open-domain QA without relying on specialized pre-training methods like salient span masking [3]. It outperforms systems such as REALM and T5+SSM, showing that hybrid approaches combining generation with retrieval can achieve state-of-the-art results efficiently. Additionally, the RAG model’s retrieval component is validated for its effectiveness, and updates to this component can be performed without requiring retraining.

### Summary

In summary, DPR focuses on dense passage retrieval using a complex dual-encoder framework, while RAG integrates retrieval capabilities with parametric generation in a hybrid approach that shows competitive performance even when simpler methods are used. Both systems aim for improved open-domain QA, but they differ in their reliance on specialized components and the complexity of their underlying architectures.\n\n---\n\n## D2 (broad) [CROSS-PAPER] — Naive RAG\n\n**Question:** What problems do dense passage retrieval and retrieval-augmented generation papers address, and how do their overall approaches differ?\n\n**Naive RAG papers:** DPR (Dense Passage Retrieval) (2004.04906)\n\n**Sentence-retrieval window papers:** DPR (Dense Passage Retrieval) (2004.04906)\n\n### Naive RAG\n\nDense passage retrieval and retrieval-augmented generation papers primarily address improving the efficiency and effectiveness of retrieving relevant passages for open-domain question answering tasks [2, 3]. Dense passage retrieval focuses on indexing a large number of text passages into a low-dimensional space where they can be efficiently retrieved based on query relevance. The overall approach in dense passage retrieval involves training models to learn dense vector representations that capture semantic similarities between questions and passages without requiring exact token matching [1, 4].

In contrast, retrieval-augmented generation papers aim to leverage the efficiency of traditional sparse vector retrieval methods like BM25 while enhancing their performance by integrating them with generative models. This approach often skips passage retrieval altogether, opting instead to directly encode candidate answer phrases as vectors for retrieval [4, 5]. By doing so, these papers attempt to bridge the gap between the high precision of dense retrieval and the broader applicability and efficiency of sparse vector methods.

The key differences in their approaches lie in the nature of the models used—dense passage retrievers employ discriminatively trained encoders to generate dense vectors for questions and passages [1], while retrieval-augmented generation may use a combination of BM25 scores with generative model outputs or directly encode answer phrases as vectors for retrieval, potentially bypassing traditional passage retrieval steps entirely [4, 5].\n\n### Sentence-retrieval window\n\nDense passage retrieval papers address the challenge of efficiently retrieving relevant passages from large document collections to answer open-domain questions. The key approach involves mapping both text passages and input questions into a low-dimensional continuous space using dual encoders, allowing for fast nearest-neighbor search at runtime [2].

In contrast, traditional sparse retrieval methods often rely on inverted indexes and keyword matching, which may not capture semantic similarities as effectively as dense representations [4]. Dense passage retrieval can outperform these methods by leveraging advanced encoder architectures and similarity functions to improve the relevance of retrieved passages [3].

The overall approaches differ in several ways:
- **Encoding Method**: Sparse retrievers typically use simpler encoding techniques or term frequency–inverse document frequency (TF-IDF) based methods, while dense retrievers employ neural networks like BERT-based encoders to create dense vector representations.
- **Efficiency and Scalability**: Dense retrieval is designed to handle large-scale datasets more efficiently than traditional sparse methods due to its ability to scale with modern indexing techniques [3].
- **Learning Objective**: Traditional approaches often focus on lexical match, whereas dense retrieval aims for semantic similarity through complex model training regimes that include negative sampling and specific learning rates [1].

These differences highlight how dense passage retrieval offers a promising alternative to traditional information retrieval methods in open-domain question answering systems.\n\n---\n\n## D3 (boundary) [SINGLE] — Naive RAG\n\n**Question:** In the DPR introduction, what concrete question-and-context example (including the Lord of the Rings villain) do the authors use to show that dense encodings can match synonyms or paraphrases that share no tokens?\n\n**Naive RAG papers:** DPR (Dense Passage Retrieval) (2004.04906)\n\n**Sentence-retrieval window papers:** DPR (Dense Passage Retrieval) (2004.04906)\n\n### Naive RAG\n\nIn the introduction of the paper [1], the authors provide an example to illustrate how dense encodings can match synonyms or paraphrases that share no tokens. They use the question "Who is the bad guy in lord of the rings?" and mention that this can be answered from the context "Sala Baker is best known for portraying the villain Sauron in the Lord of the Rings trilogy." The authors state that a term-based system would struggle to retrieve this relevant context, whereas a dense retrieval system could better match "bad guy" with "villain" [1].\n\n### Sentence-retrieval window\n\nThe authors use the example of the question "Who is the bad guy in lord of the rings?" (cited from [2], [5]) and the context "Sala Baker is best known for portraying the villain Sauron in the Lord of the Rings trilogy." to illustrate that dense encodings can match synonyms or paraphrases that share no tokens. Specifically, they explain how a term-based system might struggle to retrieve this context because it does not contain the token "villain," whereas a dense retrieval system would be able to better match "bad guy" with "villain."\n\n---\n\n## D4 (boundary) [SINGLE] — Sentence-retrieval window\n\n**Question:** In DPR in-batch negative training, what happens to accuracy as batch size grows, and what do the authors find when adding a single BM25 hard-negative passage that does not contain the answer?\n\n**Naive RAG papers:** DPR (Dense Passage Retrieval) (2004.04906)\n\n**Sentence-retrieval window papers:** DPR (Dense Passage Retrieval) (2004.04906)\n\n### Naive RAG\n\nIn DPR in-batch negative training, accuracy improves consistently as the batch size grows [1]. The authors find that adding a single BM25 hard-negative passage, which does not contain the answer string but has high BM25 scores given the question, significantly improves the result. However, adding two such BM25 negatives does not provide further improvement [1].

Specifically, in Table 3 of the paper, the addition of one BM25 negative (G.+BM25 (1)) leads to substantial improvements in top-5, top-20, and top-100 retrieval accuracy compared to using only gold negatives. The results are further improved when combining both types of negatives (gold and BM25), but adding a second BM25 negative does not offer additional benefits [1].

The key differences noted by the authors include:
- Using similar configurations like 7 gold negative passages in their experiments, in-batch negative training significantly enhances the retrieval accuracy.
- The use of BM25 negatives as an additional type of negative passage improves the results substantially when used alone or combined with gold negatives.

Overall, these findings suggest that while increasing batch size is beneficial for model performance, carefully selecting and incorporating hard negatives like BM25 can provide significant enhancements in specific contexts.\n\n### Sentence-retrieval window\n\nIn DPR in-batch negative training, accuracy consistently improves as the batch size grows [5]. The authors find that adding a single BM25 hard-negative passage that does not contain the answer string improves the results substantially compared to using only gold (positive) passages or random negatives [2]. However, adding two such BM25 hard negatives does not provide additional improvement [2].

Table 3 from the context shows that incorporating one BM25 negative with in-batch training increases top-100 accuracy to 84.9%, while using two BM25 negatives only achieves 84.0% for a batch size of 127+128 questions [3].\n\n---\n\n## E1 (equation) [SINGLE] — Naive RAG\n\n**Question:** In DPR training section 3.2, what does the loss function L(q_i, p+_i, p-_i,1, ..., p-_i,n) equal, and how is it related to sim(q, p) from Eq. (1)?\n\n**Naive RAG papers:** DPR (Dense Passage Retrieval) (2004.04906)\n\n**Sentence-retrieval window papers:** DPR (Dense Passage Retrieval) (2004.04906)\n\n### Naive RAG\n\nIn section 3.2 of the paper [1], the loss function \(L(q_i, p^+_i, p^-_{i,1}, \ldots, p^-_{i,n})\) is defined as the negative log likelihood of the positive passage:

\[ L(q_{i},p^{+}_{i},p^{-}_{i,1},\cdots,p^{-}_{i,n}) = -\log\frac{e^{\mathrm{sim}(q_{i},p_{i}^{+})}}{e^{\mathrm{sim}(q_{i},p_{i}^{+})}+\sum_{j=1}^{n}{e^{\mathrm{sim}(q_{i},p^{-}_{i,j})}}} \]

This loss function relates to the similarity measure \(\mathrm{sim}(q, p)\) from Eq. (1), which is defined as:

\[ \mathrm{sim}(q,p)=E_{Q}(q)^{\intercal}E_{P}(p) \] [5]

Here, \(E_Q(q)\) and \(E_P(p)\) are the vector representations of question \(q\) and passage \(p\), respectively. The similarity function used is the dot product in this context.\n\n### Sentence-retrieval window\n\nIn section 3.2 of [1], the loss function \(L(q_{i},p^{+}_{i},p^{-}_{i,1},\cdots,p^{-}_{i,n})\) is defined as:

\[ L(q_{i},p^{+}_{i},p^{-}_{i,1},\cdots,p^{-}_{i,n}) = -\log\frac{e^{\mathrm{sim}(q_{i},p_{i}^{+})}}{e^{\mathrm{sim}(q_{i},p_{i}^{+})}+\sum_{j=1}^{n}{e^{\mathrm{sim}(q_{i},p^{-}_{i,j})}}} \]

This loss function is related to the similarity function \( \mathrm{sim}(q, p) \) from Eq. (1), which defines the dot product between the question vector and passage vector as:

\[ \mathrm{sim}(q,p)=E_{Q}(q)^{\intercal}E_{P}(p). \]

The loss function essentially computes the negative log-likelihood of selecting the positive passage over all other passages, using the similarity scores derived from the dot product (Eq. 1).\n\n---\n\n## E3 (equation) [SINGLE] — Naive RAG\n\n**Question:** How does RAG train for open-domain QA with respect to the negative log-likelihood of answers when questions and answers are treated as input-output text pairs (x, y)?\n\n**Naive RAG papers:** RAG (Retrieval-Augmented Generation) (2005.11401)\n\n**Sentence-retrieval window papers:** RAG (Retrieval-Augmented Generation) (2005.11401)\n\n### Naive RAG\n\nAccording to the provided context [1], RAG trains for open-domain QA by treating questions and answers as input-output text pairs (x, y) and minimizing the negative log-likelihood of answers directly during training. This approach contrasts with extractive QA paradigms where answers are extracted from retrieved documents, and "closed-book" approaches that generate answers but do not use retrieval [1].\n\n### Sentence-retrieval window\n\nAccording to the context provided, RAG trains for open-domain QA by directly minimizing the negative log-likelihood of answers when questions and answers are treated as input-output text pairs (x, y). Specifically:

"We treat questions and answers as input-output text pairs (x,y) and train RAG by directly minimizing the negative log-likelihood of answers." [1, 5]\n\n---\n