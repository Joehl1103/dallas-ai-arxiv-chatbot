"""Smoke-test Gate 1 (main) + Gate 2 (qa) via live /ask endpoint."""
from __future__ import annotations

import sys

import requests

BASE = "http://localhost:8000"

CASES = [
    # name, query, answer_must_contain, answer_must_not_contain, min_sources, min_top_score
    ("gate1-greeting", "hi", "Hello!", None, 0, None),
    ("gate2-out-corpus", "best pizza places near me", "doesn't seem to be covered", "weak match", 0, None),
    ("gate2-gray-zone", "How do transformers work?", "weak match", None, 0, None),
    ("in-corpus-strong", "Which QA benchmarks are used for evaluation?", None, "weak match", 1, 0.60),
    ("in-corpus-ok", "How is DPR trained?", None, "weak match", 1, 0.60),
]


def main() -> int:
    failed = 0
    for name, query, must_contain, must_not_contain, min_sources, min_top_score in CASES:
        try:
            resp = requests.post(
                f"{BASE}/ask",
                json={"query": query, "k": 5},
                timeout=120,
            )
            resp.raise_for_status()
            data = resp.json()
        except requests.RequestException as exc:
            print(f"FAIL {name}: request error — {exc}")
            failed += 1
            continue

        answer = data.get("answer", "")
        sources = data.get("sources", [])
        top = sources[0]["score"] if sources else None

        ok = True
        reasons: list[str] = []

        if must_contain and must_contain.lower() not in answer.lower():
            ok = False
            reasons.append(f"expected answer containing {must_contain!r}")

        if must_not_contain and must_not_contain.lower() in answer.lower():
            ok = False
            reasons.append(f"did not expect answer containing {must_not_contain!r}")

        if len(sources) < min_sources:
            ok = False
            reasons.append(f"expected >= {min_sources} sources, got {len(sources)}")

        if min_top_score is not None:
            if top is None:
                ok = False
                reasons.append(f"expected top score >= {min_top_score}, got no sources")
            elif top < min_top_score:
                ok = False
                reasons.append(f"expected top score >= {min_top_score}, got {top:.3f}")

        status = "PASS" if ok else "FAIL"
        top_s = f"{top:.3f}" if top is not None else "n/a"
        preview = answer[:90].replace("\n", " ")
        print(f"{status} {name} | top={top_s} | sources={len(sources)} | {preview!r}")
        if reasons:
            for r in reasons:
                print(f"       - {r}")
            failed += 1

    print(f"\n{len(CASES) - failed}/{len(CASES)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
