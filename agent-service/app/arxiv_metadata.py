from __future__ import annotations

"""
Fetch lightweight paper metadata (title, abstract, authors, published date)
from the arXiv Atom API — a cheap, metadata-only endpoint, distinct from the
full-text ar5iv/PDF loader in app/ingest/loader.py used for ingestion.

Results are cached in-process, keyed by arXiv id, since paper metadata is
effectively immutable once published (titles/abstracts do not change after
the fact for our purposes). A plain module-level dict is enough — no TTL,
no persistence needed.

Seam for future work: GET /corpus (app/main.py) calls fetch_metadata() to
build its rows today. The planned on-demand-ingestion flow (pick/paste an
arXiv id -> preview its metadata -> ingest) will reuse this exact same
fetch_metadata() call to render the preview before a user commits to
ingesting a paper — so changes here should stay id-list-in, metadata-out.

Example:
    metadata = fetch_metadata(["2004.04906", "2005.11401"])
    metadata["2004.04906"].title  # "Dense Passage Retrieval for Open-Domain..."
"""

import re
from dataclasses import dataclass
from xml.etree.ElementTree import Element  # type-only: safe, not used to parse

import requests
from defusedxml import ElementTree

ARXIV_API_URL = "https://export.arxiv.org/api/query"
ATOM_NAMESPACE = "{http://www.w3.org/2005/Atom}"
REQUEST_TIMEOUT_SECONDS = 15


@dataclass(frozen=True)
class PaperMetadata:
    """One paper's arXiv metadata, as parsed from the Atom feed."""

    arxiv_id: str
    title: str
    abstract: str
    authors: list[str]
    published: str


# In-process cache: arxiv_id -> PaperMetadata. Metadata is treated as
# immutable, so once an id is cached we never re-fetch it.
_metadata_cache: dict[str, PaperMetadata] = {}


def clear_metadata_cache() -> None:
    """Empty the in-process cache. Used by tests to isolate cases from each other."""
    _metadata_cache.clear()


def fetch_metadata(arxiv_ids: list[str]) -> dict[str, PaperMetadata]:
    """
    Return {arxiv_id: PaperMetadata} for the given ids, serving cached ids
    from memory and fetching only the uncached ones from arXiv.

    Input:
        arxiv_ids: list of arXiv ids, e.g. ["2004.04906", "2005.11401"].
    Output:
        dict mapping each requested id to its PaperMetadata. If the arXiv
        fetch fails (network error, bad response, unparsable XML), the
        uncached ids are simply omitted from the result — callers must treat
        a missing id as "no metadata available" rather than an error. This
        is the graceful-degradation contract GET /corpus relies on.
    """
    if not arxiv_ids:
        return {}

    uncached_ids = [
        arxiv_id for arxiv_id in arxiv_ids if arxiv_id not in _metadata_cache
    ]

    if uncached_ids:
        fetched = _fetch_uncached(uncached_ids)
        for arxiv_id, metadata in fetched.items():
            _metadata_cache[arxiv_id] = metadata

    return {
        arxiv_id: _metadata_cache[arxiv_id]
        for arxiv_id in arxiv_ids
        if arxiv_id in _metadata_cache
    }


def _fetch_uncached(arxiv_ids: list[str]) -> dict[str, PaperMetadata]:
    """
    Call the arXiv Atom API for exactly the given (uncached) ids and parse
    the response. Returns {} on any failure instead of raising, so a single
    flaky call to arXiv never turns into a 502 for GET /corpus.
    """
    id_list = ",".join(arxiv_ids)

    try:
        with requests.Session() as session:
            response = session.get(
                ARXIV_API_URL,
                params={"id_list": id_list},
                timeout=REQUEST_TIMEOUT_SECONDS,
            )
            response.raise_for_status()
    except requests.RequestException:
        return {}

    try:
        return _parse_atom_feed(response.text)
    except ElementTree.ParseError:
        return {}


def _parse_atom_feed(xml_text: str) -> dict[str, PaperMetadata]:
    """
    Parse an arXiv Atom feed (as returned by export.arxiv.org/api/query)
    into {arxiv_id: PaperMetadata}. One <entry> per paper.
    """
    root = ElementTree.fromstring(xml_text)
    results: dict[str, PaperMetadata] = {}

    for entry in root.findall(f"{ATOM_NAMESPACE}entry"):
        arxiv_id = _extract_arxiv_id(entry)
        if not arxiv_id:
            continue

        title = _text_of(entry, "title")
        abstract = _text_of(entry, "summary")
        published = _text_of(entry, "published")
        authors = [
            _text_of(author, "name")
            for author in entry.findall(f"{ATOM_NAMESPACE}author")
        ]
        authors = [name for name in authors if name]

        results[arxiv_id] = PaperMetadata(
            arxiv_id=arxiv_id,
            title=title,
            abstract=abstract,
            authors=authors,
            published=published,
        )

    return results


def _text_of(element: Element, tag: str) -> str:
    """Read and whitespace-normalize a child element's text, or "" if absent."""
    child = element.find(f"{ATOM_NAMESPACE}{tag}")
    if child is None or child.text is None:
        return ""
    return _normalize_whitespace(child.text)


def _extract_arxiv_id(entry: Element) -> str:
    """
    Pull the bare arXiv id (e.g. "2004.04906") out of an <entry>'s <id>,
    which arrives as a full URL like "http://arxiv.org/abs/2004.04906v3".
    """
    id_element = entry.find(f"{ATOM_NAMESPACE}id")
    if id_element is None or id_element.text is None:
        return ""

    match = re.search(r"abs/(.+?)(?:v\d+)?$", id_element.text.strip())
    if not match:
        return ""
    return match.group(1)


def _normalize_whitespace(value: str) -> str:
    collapsed = re.sub(r"\s+", " ", value)
    return collapsed.strip()
