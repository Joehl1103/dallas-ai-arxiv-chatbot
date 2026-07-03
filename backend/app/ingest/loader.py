from __future__ import annotations

"""
Load arXiv papers into structured sections for downstream RAG indexing.

Primary strategy:
1) Try ar5iv HTML (cleaner section structure).
2) Fall back to PDF text extraction if HTML fails.

Example:
    loader = ArxivLoader()
    doc = loader.load("2004.04906")

Input:
    arxiv_id: "2004.04906"

Output (PaperDocument):
    {
      "arxiv_id": "2004.04906",
      "title": "...",
      "source_url": "https://ar5iv.org/abs/2004.04906",
      "sections": [{"section_title": "1 Introduction", "text": "..."}],
      "metadata": {"source": "ar5iv_html", "arxiv_id": "2004.04906"}
    }
"""

import re
from dataclasses import dataclass
from io import BytesIO

import fitz
import requests
from bs4 import BeautifulSoup, Tag

from app.ingest.models import PaperDocument, SectionChunk

AR5IV_URL = "https://ar5iv.org/abs/{arxiv_id}"
ARXIV_PDF_URL = "https://arxiv.org/pdf/{arxiv_id}.pdf"


class ArxivLoaderError(RuntimeError):
    """Raised when a paper cannot be loaded from HTML or PDF."""


@dataclass(frozen=True)
class _HtmlSection:
    title: str
    lines: list[str]


class ArxivLoader:
    """Fetch and parse arXiv papers into PaperDocument objects."""

    def __init__(self, timeout_seconds: int = 30) -> None:
        self._timeout_seconds = timeout_seconds
        self._session = requests.Session()

    def load_arxiv_html(self, arxiv_id: str) -> PaperDocument:
        """
        Parse ar5iv HTML into section-aware text.

        Input:
            arxiv_id: arXiv id string like "2004.04906".
        Output:
            PaperDocument with section titles from HTML h2/h3 headings.
        Raises:
            ArxivLoaderError when no usable sections are extracted.
        """
        url = AR5IV_URL.format(arxiv_id=arxiv_id)
        response = self._session.get(url, timeout=self._timeout_seconds)
        response.raise_for_status()

        soup = BeautifulSoup(response.text, "html.parser")
        title = self._extract_title(soup, arxiv_id)
        self._remove_noise(soup)
        sections = self._extract_sections_from_html(soup)
        if not sections:
            raise ArxivLoaderError(f"No content sections parsed from ar5iv HTML for {arxiv_id}.")

        return PaperDocument(
            arxiv_id=arxiv_id,
            title=title,
            source_url=url,
            sections=sections,
            metadata={"source": "ar5iv_html", "arxiv_id": arxiv_id},
        )

    def load_pdf_fallback(self, arxiv_id: str) -> PaperDocument:
        """
        Parse arXiv PDF page-by-page when HTML parsing is unavailable.

        Input:
            arxiv_id: arXiv id string like "2004.04906".
        Output:
            PaperDocument where each section is a page ("Page 1", "Page 2", ...).
        Raises:
            ArxivLoaderError when extracted PDF text is empty.
        """
        pdf_url = ARXIV_PDF_URL.format(arxiv_id=arxiv_id)
        response = self._session.get(pdf_url, timeout=self._timeout_seconds)
        response.raise_for_status()

        raw_bytes = BytesIO(response.content)
        doc = fitz.open(stream=raw_bytes.read(), filetype="pdf")
        page_sections: list[SectionChunk] = []
        for page_index, page in enumerate(doc, start=1):
            text = _normalize_whitespace(page.get_text("text"))
            if text:
                page_sections.append(
                    SectionChunk(
                        section_title=f"Page {page_index}",
                        text=text,
                    )
                )

        if not page_sections:
            raise ArxivLoaderError(f"PDF fallback produced no text for {arxiv_id}.")

        title = _extract_pdf_title(page_sections[0].text, arxiv_id)
        return PaperDocument(
            arxiv_id=arxiv_id,
            title=title,
            source_url=pdf_url,
            sections=page_sections,
            metadata={"source": "pdf_fallback", "arxiv_id": arxiv_id},
        )

    def load(self, arxiv_id: str) -> PaperDocument:
        """
        Load one paper with HTML-first fallback policy.

        Input:
            arxiv_id: arXiv id.
        Output:
            PaperDocument parsed from HTML or PDF.
        """
        try:
            return self.load_arxiv_html(arxiv_id)
        except Exception as html_error:
            try:
                return self.load_pdf_fallback(arxiv_id)
            except Exception as pdf_error:
                raise ArxivLoaderError(
                    f"Failed to load arXiv paper {arxiv_id} via HTML and PDF fallback."
                ) from Exception(f"HTML error: {html_error}; PDF error: {pdf_error}")

    def _extract_title(self, soup: BeautifulSoup, arxiv_id: str) -> str:
        heading = soup.find("h1")
        if heading and isinstance(heading, Tag):
            title = _normalize_whitespace(heading.get_text(" ", strip=True))
            if title:
                return title
        return f"arXiv {arxiv_id}"

    def _remove_noise(self, soup: BeautifulSoup) -> None:
        for selector in ("nav", "footer", "script", "style", "noscript", "aside"):
            for tag in soup.find_all(selector):
                tag.decompose()

        # Remove common noise wrappers seen in scholarly HTML pages.
        for css_class in ("ltx_page_footer", "ltx_sidebar", "ltx_role_footnote"):
            for tag in soup.select(f".{css_class}"):
                tag.decompose()

    def _extract_sections_from_html(self, soup: BeautifulSoup) -> list[SectionChunk]:
        header_tags = soup.find_all(["h2", "h3"])
        html_sections: list[_HtmlSection] = []

        for header in header_tags:
            if not isinstance(header, Tag):
                continue
            section_title = _normalize_whitespace(header.get_text(" ", strip=True))
            if not section_title:
                continue

            lines: list[str] = []
            for sibling in header.next_siblings:
                if isinstance(sibling, Tag) and sibling.name in {"h2", "h3"}:
                    break
                if isinstance(sibling, Tag):
                    line = _normalize_whitespace(sibling.get_text(" ", strip=True))
                    if line:
                        lines.append(line)

            if lines:
                html_sections.append(_HtmlSection(title=section_title, lines=lines))

        # Fallback: if heading based extraction yields nothing, gather paragraphs.
        if not html_sections:
            paragraphs = [
                _normalize_whitespace(p.get_text(" ", strip=True))
                for p in soup.find_all("p")
                if isinstance(p, Tag)
            ]
            paragraph_text = [text for text in paragraphs if text]
            if paragraph_text:
                html_sections = [_HtmlSection(title="Main Content", lines=paragraph_text)]

        section_chunks: list[SectionChunk] = []
        for section in html_sections:
            text = _normalize_whitespace(" ".join(section.lines))
            if text:
                section_chunks.append(
                    SectionChunk(
                        section_title=section.title,
                        text=text,
                    )
                )
        return section_chunks


def load_many(arxiv_ids: list[str]) -> list[PaperDocument]:
    """
    Load multiple papers using the same HTML-first/fallback parsing policy.

    Example:
        docs = load_many(["2004.04906", "2005.11401"])

    Input:
        arxiv_ids: list of arXiv ids.
    Output:
        list of PaperDocument, one per id.
    """
    loader = ArxivLoader()
    documents: list[PaperDocument] = []
    for arxiv_id in arxiv_ids:
        documents.append(loader.load(arxiv_id))
    return documents


def _normalize_whitespace(value: str) -> str:
    collapsed = re.sub(r"\s+", " ", value)
    return collapsed.strip()


def _extract_pdf_title(first_page_text: str, arxiv_id: str) -> str:
    lines = [line.strip() for line in first_page_text.split(". ") if line.strip()]
    if lines:
        candidate = lines[0]
        if len(candidate) > 200:
            candidate = candidate[:200].strip()
        if candidate:
            return candidate
    return f"arXiv {arxiv_id}"
