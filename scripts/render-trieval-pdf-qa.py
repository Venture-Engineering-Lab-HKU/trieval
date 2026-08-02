#!/usr/bin/env python3
"""Render representative original/text/visual pages for PDF-variant QA."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import fitz  # type: ignore


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--manifest",
        default="reports/trieval-experiment/pdf-variants/variant-manifest.json",
    )
    parser.add_argument("--out-dir", default="tmp/pdfs/trieval-seven-deck-qa")
    return parser.parse_args()


def fitted(source: fitz.Rect, target: fitz.Rect) -> fitz.Rect:
    scale = min(target.width / source.width, target.height / source.height)
    width = source.width * scale
    height = source.height * scale
    return fitz.Rect(
        target.x0 + (target.width - width) / 2,
        target.y0 + (target.height - height) / 2,
        target.x0 + (target.width + width) / 2,
        target.y0 + (target.height + height) / 2,
    )


def main() -> None:
    args = parse_args()
    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    output_dir = Path(args.out_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    for group in manifest["deck_variants"]:
        variants = {variant["id"]: variant for variant in group["variants"]}
        document = fitz.open()
        page = document.new_page(width=1400, height=620)
        page.insert_text(
            (30, 32),
            f"{group['source_deck_id']} - {group.get('source_team_name') or ''}",
            fontsize=18,
            fontname="hebo",
        )
        for index, (variant_id, label) in enumerate(
            [
                ("original", "Original"),
                ("text_layout", "Text with layout"),
                ("visuals_layout", "Visuals with layout"),
            ]
        ):
            source = fitz.open(variants[variant_id]["path"])
            try:
                source_page = source[source.page_count // 2]
                pixmap = source_page.get_pixmap(matrix=fitz.Matrix(0.9, 0.9), alpha=False)
                column = fitz.Rect(20 + index * 460, 75, 450 + index * 460, 600)
                page.insert_text((column.x0, 62), label, fontsize=12, fontname="hebo")
                page.insert_image(
                    fitted(source_page.rect, column),
                    stream=pixmap.tobytes("png"),
                )
            finally:
                source.close()
        pdf_path = output_dir / f"{group['source_deck_id']}.pdf"
        png_path = output_dir / f"{group['source_deck_id']}.png"
        document.save(pdf_path, garbage=4, deflate=True)
        document[0].get_pixmap(matrix=fitz.Matrix(1.2, 1.2), alpha=False).save(png_path)
        document.close()
        print(png_path)


if __name__ == "__main__":
    main()
