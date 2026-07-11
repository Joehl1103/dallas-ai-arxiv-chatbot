from pydantic import BaseModel, Field


class SectionChunk(BaseModel):
    section_title: str
    text: str


class PaperDocument(BaseModel):
    arxiv_id: str
    title: str
    source_url: str
    sections: list[SectionChunk]
    metadata: dict[str, str] = Field(default_factory=dict)
    references_text: str = ""
