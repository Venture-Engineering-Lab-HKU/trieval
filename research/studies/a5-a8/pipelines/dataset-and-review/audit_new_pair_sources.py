#!/usr/bin/env python3
import csv
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

NS = {
    "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
}


ROOT = Path(__file__).resolve().parents[1]


def normalize_name(value):
    value = (value or "").lower()
    value = value.replace("&", " and ")
    value = re.sub(r"[^a-z0-9]+", "", value)
    return value


def clean_number(value):
    if value in (None, ""):
        return ""
    text = str(value)
    if text.endswith(".0"):
        text = text[:-2]
    return text


def folder_id(value):
    if not value:
        return ""
    match = re.search(r"/folders/([^/?#]+)", value)
    return match.group(1) if match else ""


def read_xlsx_sheet(path, sheet_name=None):
    with zipfile.ZipFile(path) as zf:
        shared_strings = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall("m:si", NS):
                shared_strings.append("".join(t.text or "" for t in si.findall(".//m:t", NS)))

        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        wb_rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rid_to_target = {rel.attrib["Id"]: rel.attrib["Target"] for rel in wb_rels}

        sheet_path = None
        for sheet in wb.findall("m:sheets/m:sheet", NS):
            if sheet_name is None or sheet.attrib["name"] == sheet_name:
                rid = sheet.attrib[f"{{{NS['r']}}}id"]
                target = rid_to_target[rid]
                sheet_path = "xl/" + target.lstrip("/")
                break
        if sheet_path is None:
            raise ValueError(f"Sheet not found: {sheet_name or '(first)'}")

        sheet_rels_path = str(Path(sheet_path).parent / "_rels" / (Path(sheet_path).name + ".rels"))
        rel_targets = {}
        if sheet_rels_path in zf.namelist():
            rels = ET.fromstring(zf.read(sheet_rels_path))
            rel_targets = {rel.attrib["Id"]: rel.attrib.get("Target", "") for rel in rels}

        root = ET.fromstring(zf.read(sheet_path))
        hyperlink_targets = {}
        for link in root.findall("m:hyperlinks/m:hyperlink", NS):
            ref = link.attrib.get("ref")
            rid = link.attrib.get(f"{{{NS['r']}}}id")
            if ref and rid:
                hyperlink_targets[ref] = rel_targets.get(rid, "")

        rows = []
        for row in root.findall("m:sheetData/m:row", NS):
            row_values = {}
            row_links = {}
            for cell in row.findall("m:c", NS):
                ref = cell.attrib.get("r", "")
                col = re.match(r"([A-Z]+)", ref).group(1)
                value_node = cell.find("m:v", NS)
                value = "" if value_node is None else value_node.text or ""
                if cell.attrib.get("t") == "s" and value != "":
                    value = shared_strings[int(value)]
                row_values[col] = value
                if ref in hyperlink_targets:
                    row_links[col] = hyperlink_targets[ref]
            rows.append((row_values, row_links))

    headers = {}
    for col, value in rows[0][0].items():
        headers[col] = str(value).split("\n")[0].strip()

    records = []
    for values, links in rows[1:]:
        record = {}
        for col, header in headers.items():
            record[header] = values.get(col, "")
            if col in links:
                record[f"{header}__hyperlink"] = links[col]
        if any(str(v).strip() for v in record.values()):
            records.append(record)
    return records


def read_csv(path):
    with open(path, newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def main():
    assignment = read_xlsx_sheet(ROOT / "Assignment List.xlsx", "Sheet1")
    coding = read_xlsx_sheet(ROOT / "Coding Template.xlsx", "Sheet1")
    pair_plan = read_csv(ROOT / "comparison_output/pitch_deck_comparison_output/final_pair_plan.csv")
    missing = read_csv(ROOT / "notes/final_report_missing_after_manual_supplement.csv")
    source_roster = read_csv(ROOT / "working_analysis/vcdeck_analysis/drive-roster-inventory/source_roster.csv")
    old_pdf_inventory = read_csv(ROOT / "working_analysis/vcdeck_analysis/drive-roster-inventory/drive_pdf_inventory.csv")

    assignment = [r for r in assignment if r.get("Team_Name")]
    coding = [r for r in coding if r.get("Team_Name")]

    old_folder_ids = {r.get("folder_id", "") for r in old_pdf_inventory}
    assignment_folder_ids = set()
    for row in assignment:
        for key in ("A5_PDF__hyperlink", "A8_PDF__hyperlink", "A5_PDF", "A8_PDF"):
            fid = folder_id(row.get(key, ""))
            if fid:
                assignment_folder_ids.add(fid)

    source_by_key = {
        (clean_number(r.get("Cohort")), normalize_name(r.get("Team"))): r
        for r in source_roster
    }
    pair_by_key = {
        (clean_number(r.get("cohort")), normalize_name(r.get("team_name"))): r
        for r in pair_plan
    }
    assignment_by_key = {
        (clean_number(r.get("Cohort")), normalize_name(r.get("Team_Name"))): r
        for r in assignment
    }
    coding_by_key = {
        (clean_number(r.get("Cohort")), normalize_name(r.get("Team_Name"))): r
        for r in coding
    }

    missing_matches = []
    for row in missing:
        key = (clean_number(row.get("cohort")), normalize_name(row.get("team_name")))
        assignment_row = assignment_by_key.get(key)
        coding_row = coding_by_key.get(key)
        source_row = source_by_key.get(key)
        pair_row = pair_by_key.get(key)
        missing_matches.append({
            "cohort": row.get("cohort", ""),
            "team_id_old": row.get("team_id", ""),
            "team_name": row.get("team_name", ""),
            "old_pair_status": row.get("pair_status", ""),
            "old_reason_not_used": row.get("reason_not_used", ""),
            "assignment_list_match": "yes" if assignment_row else "no",
            "coding_template_match": "yes" if coding_row else "no",
            "source_roster_match": "yes" if source_row else "no",
            "assignment_team_id": clean_number((assignment_row or {}).get("Team_ID", "")),
            "assignment_a5_folder_id": folder_id((assignment_row or {}).get("A5_PDF__hyperlink", "") or (assignment_row or {}).get("A5_PDF", "")),
            "assignment_a8_folder_id": folder_id((assignment_row or {}).get("A8_PDF__hyperlink", "") or (assignment_row or {}).get("A8_PDF", "")),
            "assignment_a5_folder_was_in_old_inventory": "yes" if folder_id((assignment_row or {}).get("A5_PDF__hyperlink", "") or (assignment_row or {}).get("A5_PDF", "")) in old_folder_ids else "no",
            "assignment_a8_folder_was_in_old_inventory": "yes" if folder_id((assignment_row or {}).get("A8_PDF__hyperlink", "") or (assignment_row or {}).get("A8_PDF", "")) in old_folder_ids else "no",
            "old_a5_title": (pair_row or {}).get("a5_file_title", ""),
            "old_a8_title": (pair_row or {}).get("a8_file_title", ""),
            "old_a5_confidence": (pair_row or {}).get("a5_match_confidence", ""),
            "old_a8_confidence": (pair_row or {}).get("a8_match_confidence", ""),
        })

    status_counts = Counter(r.get("pair_status") for r in pair_plan)
    missing_assignment_counts = Counter((r["assignment_list_match"], r["coding_template_match"]) for r in missing_matches)
    folder_reuse_counts = Counter(
        (r["assignment_a5_folder_was_in_old_inventory"], r["assignment_a8_folder_was_in_old_inventory"])
        for r in missing_matches
    )

    out_path = ROOT / "notes/new_source_missing_pair_audit.csv"
    with open(out_path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(missing_matches[0].keys()))
        writer.writeheader()
        writer.writerows(missing_matches)

    roster_path = ROOT / "notes/assignment_list_roster_from_xlsx.csv"
    with open(roster_path, "w", newline="", encoding="utf-8") as handle:
        fieldnames = ["Cohort", "ID", "Team", "A5", "A8", "Assignment_Team_ID", "Assigned_LLM"]
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in assignment:
            writer.writerow({
                "Cohort": clean_number(row.get("Cohort", "")),
                "ID": clean_number(row.get("Team_ID", "")),
                "Team": row.get("Team_Name", ""),
                "A5": row.get("A5_PDF__hyperlink", "") or row.get("A5_PDF", ""),
                "A8": row.get("A8_PDF__hyperlink", "") or row.get("A8_PDF", ""),
                "Assignment_Team_ID": clean_number(row.get("Team_ID", "")),
                "Assigned_LLM": row.get("Assigned_LLM", ""),
            })

    print(f"assignment_rows={len(assignment)}")
    print(f"coding_rows={len(coding)}")
    print(f"old_pair_plan_rows={len(pair_plan)}")
    print(f"old_pair_status_counts={dict(status_counts)}")
    print(f"old_missing_rows={len(missing)}")
    print(f"missing_rows_matched_to_new_files={dict(missing_assignment_counts)}")
    print(f"unique_assignment_folder_ids={len(assignment_folder_ids)}")
    print(f"assignment_folder_ids_already_in_old_inventory={len(assignment_folder_ids & old_folder_ids)}")
    print(f"assignment_folder_ids_new_to_old_inventory={len(assignment_folder_ids - old_folder_ids)}")
    print(f"missing_row_folder_reuse_counts={dict(folder_reuse_counts)}")
    print(f"wrote={out_path}")
    print(f"wrote={roster_path}")

    print("\nMissing row audit preview:")
    for row in missing_matches[:20]:
        print(
            f"{row['cohort']} | {row['team_name']} | assignment={row['assignment_list_match']} "
            f"coding={row['coding_template_match']} | newFolders A5/A8 old? "
            f"{row['assignment_a5_folder_was_in_old_inventory']}/{row['assignment_a8_folder_was_in_old_inventory']}"
        )


if __name__ == "__main__":
    sys.exit(main())
