"""Find the longest 'sentences' the splitter produces for each paper.

Run from backend/:  python -m scripts.find_monster
"""
from app.ingest.loader import ArxivLoader
from app.ingest.sentence_splitter import split_sentences

#ARXIV_IDS = ["2004.04906", "2002.08909", "2005.11401", "2007.01282", "2310.11511"]
ARXIV_IDS = ["2310.11511"]

loader = ArxivLoader()
offenders = []

for arxiv_id in ARXIV_IDS:
    doc = loader.load(arxiv_id)
    for section in doc.sections:
        for s in split_sentences(section.text):
            if len(s) > 1000:
                offenders.append((len(s), arxiv_id, section.section_title, s[:120]))

offenders.sort(reverse=True)
print(f"{len(offenders)} oversized 'sentences' found\n")
for length, arxiv_id, title, preview in offenders[:10]:
    print(f"{length:>7} chars | {arxiv_id} | {title}")
    print(f"         preview: {preview!r}\n")