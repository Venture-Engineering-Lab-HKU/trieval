from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field, HttpUrl


class ParsePdfRequest(BaseModel):
    deck_id: str
    file_url: HttpUrl
    max_pages: int | None = Field(default=40, ge=1, le=120)


class ParseImageRequest(BaseModel):
    deck_id: str
    file_url: HttpUrl


class OcrPageResult(BaseModel):
    page_number: int
    ocr_markdown: str
    raw_output: dict[str, Any] = Field(default_factory=dict)
    confidence: float | None = None
    image_metadata: dict[str, Any] = Field(default_factory=dict)


class ParsePdfResponse(BaseModel):
    provider: str
    model: str
    deck_id: str
    page_count: int
    combined_markdown: str
    pages: list[OcrPageResult]
