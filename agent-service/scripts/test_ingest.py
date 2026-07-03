from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.ingest.pipeline import ingest_arxiv_ids


ARXIV_IDS = [
    "2004.04906",
    "2002.08909",
    "2005.11401",
    "2007.01282",
    "2310.11511",
]


def main() -> None:
    summary = ingest_arxiv_ids(ARXIV_IDS)
    print(summary)


if __name__ == "__main__":
    main()
