#!/usr/bin/env python3
import sys
from pathlib import Path

import fitz


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("Usage: stamp-trieval-reproducibility-pdf.py INPUT OUTPUT")

    input_path = Path(sys.argv[1]).resolve()
    output_path = Path(sys.argv[2]).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    document = fitz.open(input_path)
    metadata = document.metadata
    metadata.update(
        {
            "title": "TriEval Findings: Complete Reproducibility Inventory",
            "author": "TriEval",
            "subject": "Data, models, personas, rubrics, prompts, parameters, experiment design, and provenance",
            "keywords": "TriEval, pitch deck, reproducibility, prompts, rubrics, personas, model evaluation",
            "creator": "TriEval",
            "producer": "TriEval",
            "creationDate": "",
            "modDate": "",
        }
    )
    document.set_metadata(metadata)
    total_pages = document.page_count
    for page_number, page in enumerate(document, start=1):
        footer_y = page.rect.height - 27
        page.draw_line(
            fitz.Point(28, footer_y),
            fitz.Point(page.rect.width - 28, footer_y),
            color=(0.82, 0.86, 0.91),
            width=0.5,
        )
        page.insert_textbox(
            fitz.Rect(28, footer_y + 5, page.rect.width - 28, page.rect.height - 7),
            f'TriEval reproducibility inventory  |  {page_number} / {total_pages}',
            fontsize=6.5,
            fontname='helv',
            color=(0.42, 0.47, 0.54),
            align=fitz.TEXT_ALIGN_CENTER,
        )
    if output_path.exists():
        output_path.unlink()
    document.save(output_path, garbage=4, deflate=True)
    document.close()


if __name__ == "__main__":
    main()
