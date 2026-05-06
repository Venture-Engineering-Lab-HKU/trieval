from __future__ import annotations

import re

from .schemas import OcrPageResult


_REF_RE = re.compile(r"<\|ref\|>(.*?)<\|/ref\|>", re.DOTALL)
_DET_RE = re.compile(r"<\|det\|>.*?<\|/det\|>", re.DOTALL)
_TAG_RE = re.compile(r"<\|/?(?:ref|det)\|>")
_IMAGE_LINE_RE = re.compile(r"^\s*image\s*$", re.IGNORECASE)


def clean_deepseek_markdown(markdown: str) -> str:
    text = markdown.strip()
    if not text:
        return ""

    text = _REF_RE.sub(lambda match: match.group(1).strip(), text)
    text = _DET_RE.sub("", text)
    text = _TAG_RE.sub("", text)

    cleaned_lines: list[str] = []
    previous_blank = False
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if _IMAGE_LINE_RE.match(line):
            continue
        if not line:
            if not previous_blank:
                cleaned_lines.append("")
            previous_blank = True
            continue

        cleaned_lines.append(line)
        previous_blank = False

    return "\n".join(cleaned_lines).strip()


def normalize_page_markdown(page_number: int, markdown: str) -> str:
    cleaned = clean_deepseek_markdown(markdown)
    if not cleaned:
        cleaned = "_No readable content detected on this page._"
    return f"## Page {page_number}\n\n{cleaned}"


def combine_pages(pages: list[OcrPageResult]) -> str:
    ordered = sorted(pages, key=lambda page: page.page_number)
    return "\n\n---\n\n".join(
        normalize_page_markdown(page.page_number, page.ocr_markdown)
        for page in ordered
    )
