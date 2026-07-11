"""Which sections of the Self-RAG paper contain identical text?
from app.ingest.loader import ArxivLoader

doc = ArxivLoader().load("2310.11511")

print(f"{len(doc.sections)} sections\n")
for s in doc.sections:
    print(f"{len(s.text):>7} chars | {s.section_title}")

# fingerprint check: same first-200-chars = almost certainly duplicated content
print("\n--- suspected duplicates ---")
seen: dict[str, str] = {}
for s in doc.sections:
    key = s.text[:200]
    if key in seen:
        print(f"'{s.section_title}'  duplicates  '{seen[key]}'")
    else:
        seen[key] = s.section_title
    
print("\n--- containment check (is one section inside another?) ---")
big = [s for s in doc.sections if len(s.text) > 500]
for a in big:
    for b in big:
        if a is not b and b.text in a.text:
            print(f"'{b.section_title}' ({len(b.text)}) is INSIDE '{a.section_title}' ({len(a.text)})")"""

"""Parser health check across the full corpus."""
from app.ingest.loader import ArxivLoader

ARXIV_IDS = ["2004.04906", "2002.08909", "2005.11401", "2007.01282", "2310.11511"]

loader = ArxivLoader()
for arxiv_id in ARXIV_IDS:
    doc = loader.load(arxiv_id)
    total = sum(len(s.text) for s in doc.sections)

    contained = 0
    big = [s for s in doc.sections if len(s.text) > 500]
    for a in big:
        for b in big:
            if a is not b and b.text in a.text:
                contained += 1

    print(f"{arxiv_id}: {len(doc.sections)} sections, {total:,} chars, "
          f"{contained} containments, source={doc.metadata.get('source')}")
    
    print("  references captured:", len(doc.references_text), "chars")