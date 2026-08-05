#!/usr/bin/env python3
"""Read-only OOXML extraction for the Cohort 4 A8 scoring workbook."""

from __future__ import annotations

import csv
import hashlib
import json
import re
import sys
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree as ET


NS = {
    "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "pr": "http://schemas.openxmlformats.org/package/2006/relationships",
    "xdr": "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
    "dc": "http://purl.org/dc/elements/1.1/",
    "dcterms": "http://purl.org/dc/terms/",
}


def xml_root(zf: zipfile.ZipFile, name: str) -> ET.Element:
    return ET.fromstring(zf.read(name))


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def cell_coord(ref: str) -> tuple[int, int]:
    match = re.fullmatch(r"([A-Z]+)([0-9]+)", ref)
    if not match:
        raise ValueError(f"Invalid cell reference: {ref}")
    col_letters, row_text = match.groups()
    col = 0
    for char in col_letters:
        col = col * 26 + ord(char) - ord("A") + 1
    return int(row_text), col


def col_name(col: int) -> str:
    result = ""
    while col:
        col, rem = divmod(col - 1, 26)
        result = chr(ord("A") + rem) + result
    return result


def rel_target(base: str, target: str) -> str:
    if target.startswith("/"):
        return target.lstrip("/")
    base_dir = PurePosixPath(base).parent
    parts: list[str] = []
    for part in (base_dir / target).parts:
        if part == "..":
            if parts:
                parts.pop()
        elif part not in (".", ""):
            parts.append(part)
    return "/".join(parts)


def parse_rels(zf: zipfile.ZipFile, source_part: str) -> dict[str, dict[str, str]]:
    source = PurePosixPath(source_part)
    rels_part = str(source.parent / "_rels" / f"{source.name}.rels")
    if rels_part not in zf.namelist():
        return {}
    root = xml_root(zf, rels_part)
    rels: dict[str, dict[str, str]] = {}
    for rel in root.findall("pr:Relationship", NS):
        rid = rel.attrib.get("Id", "")
        target = rel.attrib.get("Target", "")
        rels[rid] = {
            "type": rel.attrib.get("Type", ""),
            "target": target,
            "resolved_target": rel_target(source_part, target),
            "target_mode": rel.attrib.get("TargetMode", "Internal"),
        }
    return rels


def parse_shared_strings(zf: zipfile.ZipFile) -> tuple[list[str], dict[str, int]]:
    if "xl/sharedStrings.xml" not in zf.namelist():
        return [], {"count": 0, "uniqueCount": 0}
    root = xml_root(zf, "xl/sharedStrings.xml")
    strings: list[str] = []
    for si in root.findall("m:si", NS):
        strings.append("".join(node.text or "" for node in si.findall(".//m:t", NS)))
    return strings, {
        "count": int(root.attrib.get("count", len(strings))),
        "uniqueCount": int(root.attrib.get("uniqueCount", len(strings))),
    }


def decode_cell(cell: ET.Element, shared_strings: list[str]) -> tuple[object, str | None]:
    formula_node = cell.find("m:f", NS)
    formula = formula_node.text if formula_node is not None else None
    cell_type = cell.attrib.get("t")
    value_node = cell.find("m:v", NS)
    raw = value_node.text if value_node is not None else None
    if cell_type == "inlineStr":
        return "".join(node.text or "" for node in cell.findall(".//m:t", NS)), formula
    if raw is None:
        return None, formula
    if cell_type == "s":
        try:
            return shared_strings[int(raw)], formula
        except (IndexError, ValueError):
            return f"<invalid shared string {raw}>", formula
    if cell_type == "b":
        return raw == "1", formula
    if cell_type in {"str", "e", "d"}:
        return raw, formula
    try:
        number = float(raw)
        return int(number) if number.is_integer() else number, formula
    except ValueError:
        return raw, formula


def parse_styles(zf: zipfile.ZipFile) -> dict[str, object]:
    if "xl/styles.xml" not in zf.namelist():
        return {}
    root = xml_root(zf, "xl/styles.xml")
    result: dict[str, object] = {}
    for tag in ("numFmts", "fonts", "fills", "borders", "cellStyleXfs", "cellXfs", "cellStyles"):
        node = root.find(f"m:{tag}", NS)
        result[tag] = int(node.attrib.get("count", len(node))) if node is not None else 0
    custom_formats = []
    for fmt in root.findall("m:numFmts/m:numFmt", NS):
        custom_formats.append({"numFmtId": fmt.attrib.get("numFmtId"), "formatCode": fmt.attrib.get("formatCode")})
    result["customNumberFormats"] = custom_formats
    return result


def parse_core_properties(zf: zipfile.ZipFile) -> dict[str, object]:
    name = "docProps/core.xml"
    if name not in zf.namelist():
        return {"present": False}
    root = xml_root(zf, name)
    fields = {}
    for child in root:
        fields[child.tag.split("}")[-1]] = child.text
    return {"present": True, "fields": fields}


def parse_persons(zf: zipfile.ZipFile) -> list[dict[str, str]]:
    name = "xl/persons/person.xml"
    if name not in zf.namelist():
        return []
    root = xml_root(zf, name)
    return [dict(node.attrib) for node in list(root)]


def parse_drawing(zf: zipfile.ZipFile, name: str) -> dict[str, object]:
    root = xml_root(zf, name)
    anchors = []
    for anchor in list(root):
        texts = [node.text or "" for node in anchor.findall(".//a:t", NS)]
        from_node = anchor.find("xdr:from", NS)
        to_node = anchor.find("xdr:to", NS)
        def point(node: ET.Element | None) -> dict[str, int] | None:
            if node is None:
                return None
            result = {}
            for tag in ("col", "colOff", "row", "rowOff"):
                item = node.find(f"xdr:{tag}", NS)
                if item is not None and item.text is not None:
                    result[tag] = int(item.text)
            return result
        anchors.append({
            "anchor_type": anchor.tag.split("}")[-1],
            "from": point(from_node),
            "to": point(to_node),
            "text": "".join(texts),
        })
    return {"part": name, "anchor_count": len(anchors), "anchors": anchors}


def parse_sheet(
    zf: zipfile.ZipFile,
    sheet_meta: dict[str, object],
    shared_strings: list[str],
) -> dict[str, object]:
    part = str(sheet_meta["part"])
    root = xml_root(zf, part)
    cells: list[dict[str, object]] = []
    max_row = 0
    max_col = 0
    style_counts: Counter[int] = Counter()
    formulas: list[dict[str, object]] = []
    for cell in root.findall("m:sheetData/m:row/m:c", NS):
        ref = cell.attrib["r"]
        row, col = cell_coord(ref)
        max_row = max(max_row, row)
        max_col = max(max_col, col)
        style_id = int(cell.attrib.get("s", "0"))
        style_counts[style_id] += 1
        value, formula = decode_cell(cell, shared_strings)
        item = {
            "ref": ref,
            "row": row,
            "column": col,
            "column_letter": col_name(col),
            "style_id": style_id,
            "type": cell.attrib.get("t", "n"),
            "value": value,
            "formula": formula,
        }
        cells.append(item)
        if formula is not None:
            formulas.append({"ref": ref, "formula": formula, "cached_value": value})

    rels = parse_rels(zf, part)
    drawings = []
    for drawing_node in root.findall("m:drawing", NS):
        rid = drawing_node.attrib.get(f"{{{NS['r']}}}id", "")
        rel = rels.get(rid)
        if rel and rel["resolved_target"] in zf.namelist():
            drawings.append(parse_drawing(zf, rel["resolved_target"]))

    merged = [node.attrib["ref"] for node in root.findall("m:mergeCells/m:mergeCell", NS)]
    hyperlinks = []
    for node in root.findall("m:hyperlinks/m:hyperlink", NS):
        rid = node.attrib.get(f"{{{NS['r']}}}id")
        rel = rels.get(rid or "")
        hyperlinks.append({
            "ref": node.attrib.get("ref"),
            "display": node.attrib.get("display"),
            "location": node.attrib.get("location"),
            "target": rel.get("target") if rel else None,
            "target_mode": rel.get("target_mode") if rel else None,
        })

    auto_filter = root.find("m:autoFilter", NS)
    pane = root.find("m:sheetViews/m:sheetView/m:pane", NS)
    sheet_protection = root.find("m:sheetProtection", NS)
    conditional_formats = root.findall("m:conditionalFormatting", NS)
    data_validations = root.find("m:dataValidations", NS)
    row_nodes = root.findall("m:sheetData/m:row", NS)
    col_nodes = root.findall("m:cols/m:col", NS)
    dimension = root.find("m:dimension", NS)

    return {
        **sheet_meta,
        "declared_dimension": dimension.attrib.get("ref") if dimension is not None else None,
        "observed_dimension": f"A1:{col_name(max_col)}{max_row}" if max_row and max_col else None,
        "observed_max_row": max_row,
        "observed_max_column": max_col,
        "physical_cell_count": len(cells),
        "nonempty_cell_count": sum(cell["value"] is not None or cell["formula"] is not None for cell in cells),
        "formula_count": len(formulas),
        "formulas": formulas,
        "style_counts": dict(sorted(style_counts.items())),
        "row_element_count": len(row_nodes),
        "column_definition_count": len(col_nodes),
        "merged_ranges": merged,
        "auto_filter": auto_filter.attrib.get("ref") if auto_filter is not None else None,
        "freeze_pane": dict(pane.attrib) if pane is not None else None,
        "sheet_protection": dict(sheet_protection.attrib) if sheet_protection is not None else None,
        "conditional_formatting_blocks": len(conditional_formats),
        "data_validation_count": int(data_validations.attrib.get("count", len(data_validations))) if data_validations is not None else 0,
        "hyperlinks": hyperlinks,
        "relationships": rels,
        "drawings": drawings,
        "cells": cells,
    }


def write_sheet_csv(sheet: dict[str, object], output_dir: Path) -> None:
    max_row = int(sheet["observed_max_row"])
    max_col = int(sheet["observed_max_column"])
    values = {(int(cell["row"]), int(cell["column"])): cell["value"] for cell in sheet["cells"]}
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", str(sheet["name"])).strip("_") or "sheet"
    output_path = output_dir / f"sheet_{sheet['sheet_id']}_{safe_name}.csv"
    with output_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        for row in range(1, max_row + 1):
            writer.writerow([values.get((row, col)) for col in range(1, max_col + 1)])


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: extract_ooxml.py INPUT.xlsx OUTPUT_DIR", file=sys.stderr)
        return 2
    input_path = Path(sys.argv[1]).resolve()
    output_dir = Path(sys.argv[2]).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(input_path) as zf:
        names = zf.namelist()
        shared_strings, shared_string_meta = parse_shared_strings(zf)
        workbook_root = xml_root(zf, "xl/workbook.xml")
        workbook_rels = parse_rels(zf, "xl/workbook.xml")
        sheet_metas = []
        for sheet in workbook_root.findall("m:sheets/m:sheet", NS):
            rid = sheet.attrib.get(f"{{{NS['r']}}}id", "")
            rel = workbook_rels[rid]
            sheet_metas.append({
                "name": sheet.attrib.get("name"),
                "sheet_id": int(sheet.attrib.get("sheetId", "0")),
                "state": sheet.attrib.get("state", "visible"),
                "relationship_id": rid,
                "part": rel["resolved_target"],
            })
        sheets = [parse_sheet(zf, meta, shared_strings) for meta in sheet_metas]
        for sheet in sheets:
            write_sheet_csv(sheet, output_dir)

        content_types = xml_root(zf, "[Content_Types].xml")
        content_type_overrides = [dict(node.attrib) for node in list(content_types)]
        zip_entries = []
        for info in zf.infolist():
            zip_entries.append({
                "name": info.filename,
                "uncompressed_bytes": info.file_size,
                "compressed_bytes": info.compress_size,
                "zip_timestamp_local_unspecified": datetime(*info.date_time).isoformat(),
                "zip_timestamp_timezone": "not stored by ZIP",
                "crc32": f"{info.CRC:08x}",
            })

        defined_names = []
        for node in workbook_root.findall("m:definedNames/m:definedName", NS):
            defined_names.append({**dict(node.attrib), "value": node.text})

        summary = {
            "audit_generated_at": datetime.now(timezone.utc).isoformat(),
            "input": {
                "name": input_path.name,
                "absolute_path": str(input_path),
                "size_bytes": input_path.stat().st_size,
                "sha256": sha256(input_path),
            },
            "package": {
                "entry_count": len(names),
                "entries": zip_entries,
                "content_type_overrides": content_type_overrides,
                "has_core_properties": "docProps/core.xml" in names,
                "has_app_properties": "docProps/app.xml" in names,
                "has_custom_properties": "docProps/custom.xml" in names,
                "has_vba": any(name.endswith("vbaProject.bin") for name in names),
                "has_external_links": any(name.startswith("xl/externalLinks/") for name in names),
                "has_connections": "xl/connections.xml" in names,
                "has_pivot_tables": any("pivotTable" in name for name in names),
                "has_tables": any(name.startswith("xl/tables/") for name in names),
                "has_media": any(name.startswith("xl/media/") for name in names),
                "has_comments": any("comments" in name.lower() for name in names),
            },
            "core_properties": parse_core_properties(zf),
            "persons": parse_persons(zf),
            "workbook": {
                "sheet_count": len(sheets),
                "visible_sheet_count": sum(sheet["state"] == "visible" for sheet in sheets),
                "hidden_sheet_count": sum(sheet["state"] != "visible" for sheet in sheets),
                "defined_names": defined_names,
                "workbook_properties": dict(workbook_root.find("m:workbookPr", NS).attrib) if workbook_root.find("m:workbookPr", NS) is not None else {},
                "calculation_properties": dict(workbook_root.find("m:calcPr", NS).attrib) if workbook_root.find("m:calcPr", NS) is not None else {},
            },
            "shared_strings": shared_string_meta,
            "styles": parse_styles(zf),
            "sheets": sheets,
        }

    output_path = output_dir / "workbook_ooxml_audit.json"
    output_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({
        "output": str(output_path),
        "sha256": summary["input"]["sha256"],
        "sheets": [
            {
                "name": sheet["name"],
                "dimension": sheet["observed_dimension"],
                "nonempty_cells": sheet["nonempty_cell_count"],
                "formulas": sheet["formula_count"],
                "drawings": sum(item["anchor_count"] for item in sheet["drawings"]),
            }
            for sheet in sheets
        ],
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
