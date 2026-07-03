from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.ingest.loader import load_many

ARXIV_IDS = [
    "2004.04906",
    "2002.08909",
    "2005.11401",
    "2007.01282",
    "2310.11511",
]


def main() -> None:
    documents = load_many(ARXIV_IDS)
    for doc in documents:
        print("=" * 80)
        print(f"arXiv ID: {doc.arxiv_id}")
        print(f"Title: {doc.title}")
        print("First 5 section titles:")
        for section in doc.sections[:5]:
            print(f"  - {section.section_title}")
        char_count = sum(len(section.text) for section in doc.sections)
        print(f"Total character count: {char_count}")


if __name__ == "__main__":
    main()
