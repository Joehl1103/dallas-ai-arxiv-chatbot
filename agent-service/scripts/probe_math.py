"""Show what a <math> element looks like: rendered location vs flattened junk."""
import requests
from bs4 import BeautifulSoup

html = requests.get("https://ar5iv.org/abs/2310.11511", timeout=30).text
soup = BeautifulSoup(html, "html.parser")

math_tags = soup.find_all("math")
print(f"number of <math> elements: {len(math_tags)}\n")

# The three worst offenders
worst = sorted(math_tags, key=lambda m: len(m.get_text()), reverse=True)[:3]

for i, m in enumerate(worst, 1):
    # Where is it? Walk up to the enclosing section and grab its heading
    section = m.find_parent("section")
    heading = section.find(["h2", "h3", "h4"]) if section else None
    where = heading.get_text(" ", strip=True) if heading else "(unknown section)"

    # What the equation SHOULD be: ar5iv stores the original LaTeX in alttext
    alttext = m.get("alttext", "(no alttext)")

    print(f"--- Offender {i}: in section: {where}")
    print(f"    the actual equation (LaTeX source): {alttext[:200]}")
    print(f"    what your loader currently extracts ({len(m.get_text())} chars of junk):")
    print(f"    {repr(m.get_text()[:250])}")
    print()
    print("longest alttext:", max(len(m.get("alttext", "")) for m in math_tags), "chars")

from app.ingest.loader import ArxivLoader
doc = ArxivLoader().load("2310.11511")
all_text = " ".join(s.text for s in doc.sections)
print("mathchoice junk present:", "\\mathchoice" in all_text)
print("[equation] placeholders:", all_text.count("[equation]"))
print("total corpus size:", len(all_text), "chars")