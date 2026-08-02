#!/usr/bin/env python3
"""Render a PDF into ordered PNG pages for providers that accept images but not PDFs."""

from __future__ import annotations

import argparse
from pathlib import Path

import fitz


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("input_pdf", type=Path)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument("--max-width", type=int, default=1100)
    parser.add_argument("--max-pages", type=int, default=30)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    document = fitz.open(args.input_pdf)
    if document.page_count > args.max_pages:
        raise ValueError(
            f"PDF has {document.page_count} pages; configured maximum is {args.max_pages}"
        )

    for page_index in range(document.page_count):
        page = document.load_page(page_index)
        scale = min(2.0, args.max_width / max(1.0, page.rect.width))
        pixmap = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
        output_path = args.output_dir / f"page-{page_index + 1:03d}.png"
        pixmap.save(output_path)

    print(f"Rendered {document.page_count} pages to {args.output_dir}")


if __name__ == "__main__":
    main()
