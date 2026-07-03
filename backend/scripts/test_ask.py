from pathlib import Path
import json
import sys

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.agents.qa import answer_question


def main() -> None:
    query = "What problem does the DPR paper solve?"
    result = answer_question(query=query, k=5, arxiv_id="2004.04906")
    print(json.dumps(result.model_dump(), indent=2))


if __name__ == "__main__":
    main()
