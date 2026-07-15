"""
Unit tests for app/arxiv_metadata.py — the module that fetches lightweight
paper metadata (title, abstract, authors, published date) from the arXiv
Atom API and caches it in-process.

Hermetic: every test monkeypatches the HTTP call (requests.Session.get) so
no live network request is ever made. The Atom XML response is read from a
checked-in fixture file (tests/fixtures/arxiv_atom_response.xml) that mirrors
the real shape of http://export.arxiv.org/api/query?id_list=<ids>.
"""
from __future__ import annotations

from pathlib import Path

import pytest

from app import arxiv_metadata

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "arxiv_atom_response.xml"


def load_fixture_xml() -> str:
    """Read the checked-in Atom XML fixture as text."""
    return FIXTURE_PATH.read_text(encoding="utf-8")


class FakeResponse:
    """Stand-in for requests.Response — just enough surface for our fetch call."""

    def __init__(self, text: str, status_code: int = 200) -> None:
        self.text = text
        self.status_code = status_code

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise arxiv_metadata.requests.HTTPError(f"status {self.status_code}")


@pytest.fixture(autouse=True)
def clear_cache():
    """Every test starts with an empty in-process metadata cache."""
    arxiv_metadata.clear_metadata_cache()
    yield
    arxiv_metadata.clear_metadata_cache()


def test_fetch_metadata_parses_title_abstract_authors_published(monkeypatch):
    """The Atom XML fixture parses into two PaperMetadata rows with the right fields."""

    def fake_get(self, url, params=None, timeout=None):
        assert "2004.04906" in params["id_list"]
        assert "2005.11401" in params["id_list"]
        return FakeResponse(load_fixture_xml())

    monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

    results = arxiv_metadata.fetch_metadata(["2004.04906", "2005.11401"])

    assert set(results.keys()) == {"2004.04906", "2005.11401"}

    dpr = results["2004.04906"]
    assert dpr.title == "Dense Passage Retrieval for Open-Domain Question Answering"
    assert dpr.authors == ["Vladimir Karpukhin", "Barlas Oguz", "Sewon Min"]
    assert dpr.published == "2020-04-10T17:59:15Z"
    assert "Open-domain question answering" in dpr.abstract

    rag = results["2005.11401"]
    assert rag.title == "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks"
    assert rag.authors == ["Patrick Lewis", "Ethan Perez"]


def test_fetch_metadata_caches_results_across_calls(monkeypatch):
    """A second call for the same id does not hit the network again."""
    call_count = {"n": 0}

    def fake_get(self, url, params=None, timeout=None):
        call_count["n"] += 1
        return FakeResponse(load_fixture_xml())

    monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

    arxiv_metadata.fetch_metadata(["2004.04906", "2005.11401"])
    assert call_count["n"] == 1

    # Same ids again — should be served entirely from cache, no new HTTP call.
    arxiv_metadata.fetch_metadata(["2004.04906", "2005.11401"])
    assert call_count["n"] == 1


def test_fetch_metadata_only_requests_uncached_ids(monkeypatch):
    """Ids already cached are not re-requested; only the new id is fetched."""
    requested_id_lists: list[str] = []

    # A response that only ever contains a single "2004.04906" entry, so a
    # real network call would legitimately return only what was asked for —
    # proving the second fetch_metadata call must have asked arXiv for just
    # "2005.11401" to end up with both ids resolved.
    single_entry_response = """
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <id>http://arxiv.org/abs/2004.04906v3</id>
        <published>2020-04-10T17:59:15Z</published>
        <title>Dense Passage Retrieval for Open-Domain Question Answering</title>
        <summary>Open-domain question answering relies on efficient passage retrieval.</summary>
        <author><name>Vladimir Karpukhin</name></author>
      </entry>
    </feed>
    """

    def fake_get(self, url, params=None, timeout=None):
        requested_id_lists.append(params["id_list"])
        return FakeResponse(single_entry_response)

    monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

    arxiv_metadata.fetch_metadata(["2004.04906"])
    results = arxiv_metadata.fetch_metadata(["2004.04906", "2005.11401"])

    # The second call still had to ask arXiv for the uncached id, since the
    # first call's response only ever covers "2004.04906".
    assert len(requested_id_lists) == 2
    assert requested_id_lists[0] == "2004.04906"
    assert requested_id_lists[1] == "2005.11401"
    # 2005.11401 never resolves here (our stub always returns the DPR entry),
    # so the union only contains what was actually fetched — a realistic
    # graceful-degradation case where one id's fetch effectively yields
    # nothing new.
    assert "2004.04906" in results


def test_fetch_metadata_returns_empty_on_network_failure(monkeypatch):
    """
    Graceful degradation: if the arXiv fetch fails entirely (e.g. connection
    error), fetch_metadata returns an empty dict rather than raising — callers
    (the /corpus route) are responsible for filling in empty fields.
    """

    def fake_get(self, url, params=None, timeout=None):
        raise arxiv_metadata.requests.ConnectionError("network unreachable")

    monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

    results = arxiv_metadata.fetch_metadata(["2004.04906"])

    assert results == {}


def test_fetch_metadata_empty_id_list_makes_no_request(monkeypatch):
    """An empty id list is a no-op — no HTTP call, no error."""
    called = {"n": 0}

    def fake_get(self, url, params=None, timeout=None):
        called["n"] += 1
        return FakeResponse(load_fixture_xml())

    monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

    results = arxiv_metadata.fetch_metadata([])

    assert results == {}
    assert called["n"] == 0


class TestParserEdgeCases:
    """
    The Atom parser degrades gracefully on malformed/partial entries rather
    than raising — these tests exercise those defensive paths directly,
    since the happy-path fixture only covers well-formed entries.
    """

    def test_entry_with_no_authors_yields_empty_author_list(self, monkeypatch):
        """An entry with no <author> children parses with authors == []."""
        xml = """
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <id>http://arxiv.org/abs/2004.04906v3</id>
            <published>2020-04-10T17:59:15Z</published>
            <title>Dense Passage Retrieval for Open-Domain Question Answering</title>
            <summary>Open-domain question answering relies on retrieval.</summary>
          </entry>
        </feed>
        """

        def fake_get(self, url, params=None, timeout=None):
            return FakeResponse(xml)

        monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

        results = arxiv_metadata.fetch_metadata(["2004.04906"])

        assert results["2004.04906"].authors == []

    def test_entry_with_empty_summary_yields_empty_abstract(self, monkeypatch):
        """An entry with a self-closing/empty <summary> parses with abstract == ""."""
        xml = """
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <id>http://arxiv.org/abs/2004.04906v3</id>
            <published>2020-04-10T17:59:15Z</published>
            <title>Dense Passage Retrieval for Open-Domain Question Answering</title>
            <summary></summary>
            <author><name>Vladimir Karpukhin</name></author>
          </entry>
        </feed>
        """

        def fake_get(self, url, params=None, timeout=None):
            return FakeResponse(xml)

        monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

        results = arxiv_metadata.fetch_metadata(["2004.04906"])

        assert results["2004.04906"].abstract == ""

    def test_entry_with_unmatched_id_is_skipped(self, monkeypatch):
        """
        An entry whose <id> doesn't match the "abs/<id>" pattern (e.g. a
        malformed or unexpected URL) is skipped entirely rather than raising
        or appearing under an empty-string key.
        """
        xml = """
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <id>http://arxiv.org/not-an-abs-url</id>
            <published>2020-04-10T17:59:15Z</published>
            <title>Untitled</title>
            <summary>Irrelevant.</summary>
          </entry>
        </feed>
        """

        def fake_get(self, url, params=None, timeout=None):
            return FakeResponse(xml)

        monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

        results = arxiv_metadata.fetch_metadata(["2004.04906"])

        assert results == {}

    def test_feed_with_zero_entries_yields_empty_dict(self, monkeypatch):
        """A well-formed feed with no <entry> elements at all parses to {}."""
        xml = """<feed xmlns="http://www.w3.org/2005/Atom"></feed>"""

        def fake_get(self, url, params=None, timeout=None):
            return FakeResponse(xml)

        monkeypatch.setattr(arxiv_metadata.requests.Session, "get", fake_get)

        results = arxiv_metadata.fetch_metadata(["2004.04906"])

        assert results == {}
