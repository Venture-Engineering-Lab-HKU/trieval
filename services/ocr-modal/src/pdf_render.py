from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import fitz


@dataclass(frozen=True)
class RenderedPage:
    page_number: int
    image_path: Path
    width: int
    height: int


def render_pdf_pages(
    pdf_path: Path,
    output_dir: Path,
    *,
    max_pages: int | None = 40,
    zoom: float = 2.0,
) -> list[RenderedPage]:
    output_dir.mkdir(parents=True, exist_ok=True)
    pages: list[RenderedPage] = []

    with fitz.open(pdf_path) as document:
        page_limit = min(len(document), max_pages) if max_pages else len(document)
        matrix = fitz.Matrix(zoom, zoom)

        for index in range(page_limit):
            page = document.load_page(index)
            pixmap = page.get_pixmap(matrix=matrix, alpha=False)
            image_path = output_dir / f"page-{index + 1:03d}.png"
            pixmap.save(image_path)
            pages.append(
                RenderedPage(
                    page_number=index + 1,
                    image_path=image_path,
                    width=pixmap.width,
                    height=pixmap.height,
                )
            )

    return pages
