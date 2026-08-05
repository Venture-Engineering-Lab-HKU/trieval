#!/usr/bin/env python3
"""Create controlled PDF representations for the TriEval interpretation experiment."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import textwrap
from pathlib import Path

try:
    import fitz  # type: ignore
except ImportError as exc:  # pragma: no cover - dependency guidance
    raise SystemExit(
        "PyMuPDF is required. Install with: python3 -m pip install PyMuPDF"
    ) from exc


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--manifest",
        default="reports/trieval-experiment/deck-manifest.json",
        help="Deck manifest created by select-trieval-decks.mjs",
    )
    parser.add_argument("--deck-id", help="Optional deck id; by default variants are generated for every selected deck")
    parser.add_argument(
        "--out-dir",
        default="reports/trieval-experiment/pdf-variants",
        help="Output directory for generated PDFs and the variant manifest",
    )
    return parser.parse_args()


def slug(value: str) -> str:
    normalized = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return normalized[:60] or "deck"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def document_stats(path: Path) -> dict[str, int | str]:
    document = fitz.open(path)
    try:
        return {
            "page_count": document.page_count,
            "text_characters": sum(
                len(re.sub(r"\s+", "", page.get_text("text"))) for page in document
            ),
            "embedded_images": sum(len(page.get_images(full=True)) for page in document),
            "vector_drawings": sum(len(page.get_drawings()) for page in document),
            "file_size_bytes": path.stat().st_size,
            "sha256": sha256(path),
        }
    finally:
        document.close()


def create_text_with_layout(source_path: Path, output_path: Path) -> None:
    source = fitz.open(source_path)
    output = fitz.open()
    try:
        for source_page in source:
            target = output.new_page(width=source_page.rect.width, height=source_page.rect.height)
            page_dict = source_page.get_text("dict", sort=True)
            for block in page_dict.get("blocks", []):
                if block.get("type") != 0:
                    continue
                for line in block.get("lines", []):
                    for span in line.get("spans", []):
                        text = str(span.get("text", "")).strip()
                        if not text:
                            continue
                        span_rect = fitz.Rect(span["bbox"])
                        x, y = span.get("origin", (span_rect.x0, span_rect.y1))
                        font_size = max(4.5, min(float(span.get("size", 10)), 32))
                        available_width = max(2, span_rect.width * 1.02)
                        measured = fitz.get_text_length(text, fontname="helv", fontsize=font_size)
                        if measured > available_width:
                            font_size = max(2.5, font_size * available_width / measured)
                        target.insert_text(
                            (float(x), float(y)),
                            text,
                            fontsize=font_size,
                            fontname="helv",
                            color=(0, 0, 0),
                        )
        output.save(output_path, garbage=4, deflate=True)
    finally:
        output.close()
        source.close()


def create_linear_text(source_path: Path, output_path: Path) -> None:
    source = fitz.open(source_path)
    output = fitz.open()
    width, height = fitz.paper_size("a4")
    margin = 54
    font_size = 10.5
    line_height = 14
    current_page = None
    y = margin

    def add_line(line: str, bold: bool = False) -> None:
        nonlocal current_page, y
        if current_page is None or y + line_height > height - margin:
            current_page = output.new_page(width=width, height=height)
            y = margin
        current_page.insert_text(
            (margin, y),
            line,
            fontsize=font_size if not bold else 11.5,
            fontname="hebo" if bold else "helv",
            color=(0, 0, 0),
        )
        y += line_height

    try:
        for page_number, source_page in enumerate(source, start=1):
            add_line(f"Source slide {page_number}", bold=True)
            text = source_page.get_text("text", sort=True)
            for paragraph in text.splitlines():
                normalized = " ".join(paragraph.split())
                if not normalized:
                    y += line_height / 2
                    continue
                for line in textwrap.wrap(normalized, width=95, break_long_words=False):
                    add_line(line)
            y += line_height
        output.save(output_path, garbage=4, deflate=True)
    finally:
        output.close()
        source.close()


def create_visuals_with_layout(source_path: Path, output_path: Path) -> None:
    source = fitz.open(source_path)
    output = fitz.open()
    try:
        for source_page in source:
            target = output.new_page(
                width=source_page.rect.width,
                height=source_page.rect.height,
            )
            pixmap = source_page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5), alpha=False)
            target.insert_image(
                source_page.rect,
                stream=pixmap.tobytes("jpeg", jpg_quality=88),
            )
            blocks = source_page.get_text("blocks", sort=True)
            for block in blocks:
                if len(block) < 7 or block[6] != 0:
                    continue
                rectangle = fitz.Rect(block[:4])
                if rectangle.is_empty or rectangle.is_infinite:
                    continue
                target.draw_rect(
                    rectangle,
                    color=(1, 1, 1),
                    fill=(1, 1, 1),
                    overlay=True,
                )
        output.save(output_path, garbage=4, deflate=True)
    finally:
        output.close()
        source.close()


def main() -> None:
    args = parse_args()
    manifest_path = Path(args.manifest).resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    decks = manifest.get("decks", [])
    workspace_root = Path(manifest["workspace_root"])
    selected_decks = (
        [deck for deck in decks if deck.get("id") == args.deck_id]
        if args.deck_id
        else decks
    )
    if not selected_decks:
        raise SystemExit("The requested deck was not found in the manifest")

    output_dir = Path(args.out_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    variant_groups = []
    variants = []

    for selected in selected_decks:
        source_path = (workspace_root / selected["source_path"]).resolve()
        if not source_path.is_file():
            raise SystemExit(f"Source PDF not found: {source_path}")
        prefix = slug(selected.get("team_name") or selected["id"])
        text_layout = output_dir / f"{prefix}-text-with-layout.pdf"
        text_linear = output_dir / f"{prefix}-text-linear.pdf"
        visuals_layout = output_dir / f"{prefix}-visuals-with-layout.pdf"

        create_text_with_layout(source_path, text_layout)
        create_linear_text(source_path, text_linear)
        create_visuals_with_layout(source_path, visuals_layout)

        deck_variants = [
            {
                "id": "original",
                "name": "Original text, visuals, and layout",
                "path": str(source_path),
                "generation": "Unmodified source PDF",
            },
            {
                "id": "text_layout",
                "name": "Text only with spatial layout",
                "path": str(text_layout),
                "generation": "Visible text spans redrawn at their source coordinates; images and vector graphics omitted",
            },
            {
                "id": "text_linear",
                "name": "Linear text without slide layout",
                "path": str(text_linear),
                "generation": "Extracted text placed in a single-column reading order with source-slide markers",
            },
            {
                "id": "visuals_layout",
                "name": "Visuals with layout and extractable text removed",
                "path": str(visuals_layout),
                "generation": "Extractable text blocks redacted while images, charts, diagrams, and vector drawings retain their positions; text baked into images may remain visible",
            },
        ]
        for variant in deck_variants:
            variant["deck_id"] = selected["id"]
            variant["team_name"] = selected.get("team_name")
            variant["stats"] = document_stats(Path(variant["path"]))
        variants.extend(deck_variants)
        variant_groups.append(
            {
                "source_deck_id": selected["id"],
                "source_team_name": selected.get("team_name"),
                "variants": deck_variants,
            }
        )
        print(f"Created 3 controlled PDF variants for {selected['id']}")
        for variant in deck_variants:
            stats = variant["stats"]
            print(
                f"  {variant['id']}: {stats['page_count']} pages, "
                f"{stats['text_characters']} text characters, {stats['embedded_images']} images"
            )

    output_manifest = {
        "schema_version": 1,
        "source_deck_count": len(selected_decks),
        "source_manifest": str(manifest_path),
        "deck_variants": variant_groups,
        "variants": variants,
    }
    variant_manifest_path = output_dir / "variant-manifest.json"
    variant_manifest_path.write_text(json.dumps(output_manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Created {len(selected_decks) * 3} controlled PDF variants across {len(selected_decks)} decks")
    print(f"Saved {variant_manifest_path}")


if __name__ == "__main__":
    main()
