#!/usr/bin/env python3
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ROSTER = ROOT / "notes" / "assignment_list_roster_from_xlsx.csv"
DEFAULT_MANIFEST = (
    ROOT
    / "working_analysis"
    / "vcdeck_analysis"
    / "assignment-list-pdf-downloads"
    / "manifest.csv"
)
DEFAULT_OUT_DIR = (
    ROOT / "working_analysis" / "vcdeck_analysis" / "strict-assignment-source-mapping"
)


def read_csv(path):
    with open(path, newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def write_csv(path, rows, fieldnames):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def normalize(value):
    text = str(value or "").lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", "", text)


def folder_id(value):
    match = re.search(r"/folders/([^/?#]+)", str(value or ""))
    return match.group(1) if match else ""


def title_without_duplicate_marker(title):
    stem = re.sub(r"\.pdf$", "", str(title or ""), flags=re.IGNORECASE).strip()
    return re.sub(r"\s+\(\d+\)$", "", stem).strip()


def target_title(team, cohort, version):
    return normalize(f"Team {team}-cohort {cohort}- {version}")


def page_count(row):
    try:
        return int(str(row.get("page_count", "") or "0"))
    except ValueError:
        return 0


def candidate_label(row):
    return "|".join(
        [
            row.get("file_title", ""),
            f"pages={row.get('page_count', '')}",
            f"status={row.get('validation_status', '')}",
            f"id={row.get('drive_file_id', '')}",
            f"sha256={row.get('sha256', '')}",
        ]
    )


def pick_side(roster_row, manifest_rows, version):
    cohort = roster_row["Cohort"]
    team = roster_row["Team"]
    fid = folder_id(roster_row[version])
    expected = target_title(team, cohort, version)

    folder_rows = [r for r in manifest_rows if r.get("folder_id") == fid]
    exact = [
        r
        for r in folder_rows
        if normalize(title_without_duplicate_marker(r.get("file_title", ""))) == expected
    ]

    valid = [r for r in exact if r.get("validation_status") == "valid_pdf"]
    invalid = [r for r in exact if r.get("validation_status") != "valid_pdf"]

    alias_candidates = []
    if not exact and re.search(r"\d+$", team):
        alias_team = re.sub(r"\d+$", "", team).strip()
        alias_expected = target_title(alias_team, cohort, version)
        alias_candidates = [
            r
            for r in folder_rows
            if normalize(title_without_duplicate_marker(r.get("file_title", ""))) == alias_expected
        ]

    selected = None
    status = "missing_exact_match"
    reason = ""
    provisional = "0"

    if len(valid) == 1:
        selected = valid[0]
        status = "ready_unique"
        reason = "one exact valid PDF match"
    elif len(valid) > 1:
        hashes = {r.get("sha256", "") for r in valid if r.get("sha256", "")}
        non_short = [r for r in valid if page_count(r) > 1]
        short = [r for r in valid if page_count(r) <= 1]
        if len(hashes) == 1:
            selected = valid[0]
            status = "ready_duplicate_identical_hash"
            reason = "duplicate exact candidates have identical content hash"
        elif len(non_short) == 1 and len(short) >= 1:
            selected = non_short[0]
            status = "ready_duplicate_resolved_full_deck"
            reason = "one exact candidate is a full deck and the other exact candidate(s) are one-page artifacts"
        else:
            selected = sorted(valid, key=lambda r: (page_count(r), int(r.get("byte_size", "") or 0)), reverse=True)[0]
            status = "duplicate_manual_review"
            reason = "multiple exact valid candidates remain plausible; selected candidate is provisional largest file/page count"
            provisional = "1"
    elif invalid:
        selected = invalid[0]
        status = "invalid_exact_match"
        reason = "exact title match exists but PDF validation failed"
        provisional = "1"
    elif alias_candidates:
        valid_alias = [r for r in alias_candidates if r.get("validation_status") == "valid_pdf"]
        selected = valid_alias[0] if valid_alias else alias_candidates[0]
        status = "alias_manual_review"
        reason = "no exact team-title match; candidate appears only after removing trailing digit from team name"
        provisional = "1"
    else:
        reason = "no exact title match in assigned cohort/version folder"

    selected = selected or {}
    return {
        f"{version.lower()}_folder_id": fid,
        f"{version.lower()}_mapping_status": status,
        f"{version.lower()}_review_reason": reason,
        f"{version.lower()}_selected_is_provisional": provisional,
        f"{version.lower()}_drive_file_id": selected.get("drive_file_id", ""),
        f"{version.lower()}_file_title": selected.get("file_title", ""),
        f"{version.lower()}_local_path": selected.get("local_path", ""),
        f"{version.lower()}_page_count": selected.get("page_count", ""),
        f"{version.lower()}_byte_size": selected.get("byte_size", ""),
        f"{version.lower()}_sha256": selected.get("sha256", ""),
        f"{version.lower()}_validation_status": selected.get("validation_status", ""),
        f"{version.lower()}_exact_candidate_count": str(len(exact)),
        f"{version.lower()}_valid_exact_candidate_count": str(len(valid)),
        f"{version.lower()}_exact_candidates": " ; ".join(candidate_label(r) for r in exact),
        f"{version.lower()}_alias_candidates": " ; ".join(candidate_label(r) for r in alias_candidates),
    }


def pair_status(a5_status, a8_status):
    ready_statuses = {
        "ready_unique",
        "ready_duplicate_identical_hash",
        "ready_duplicate_resolved_full_deck",
    }
    if a5_status in ready_statuses and a8_status in ready_statuses:
        return "ready_for_coding"
    return "manual_review_required"


def main(argv):
    roster_path = Path(argv[1]) if len(argv) > 1 else DEFAULT_ROSTER
    manifest_path = Path(argv[2]) if len(argv) > 2 else DEFAULT_MANIFEST
    out_dir = Path(argv[3]) if len(argv) > 3 else DEFAULT_OUT_DIR

    roster_rows = [r for r in read_csv(roster_path) if r.get("Cohort") and r.get("Team")]
    manifest_rows = read_csv(manifest_path)

    output_rows = []
    for row in roster_rows:
        a5 = pick_side(row, manifest_rows, "A5")
        a8 = pick_side(row, manifest_rows, "A8")
        status = pair_status(a5["a5_mapping_status"], a8["a8_mapping_status"])
        output_rows.append(
            {
                "pair_mapping_status": status,
                "cohort": row.get("Cohort", ""),
                "team_id": row.get("ID", ""),
                "team_name": row.get("Team", ""),
                "assigned_llm": row.get("Assigned_LLM", ""),
                **a5,
                **a8,
            }
        )

    fieldnames = list(output_rows[0].keys()) if output_rows else []
    all_path = out_dir / "strict_source_mapping.csv"
    review_path = out_dir / "manual_review_required.csv"
    ready_path = out_dir / "ready_source_mapping.csv"
    write_csv(all_path, output_rows, fieldnames)
    write_csv(
        review_path,
        [r for r in output_rows if r["pair_mapping_status"] != "ready_for_coding"],
        fieldnames,
    )
    write_csv(
        ready_path,
        [r for r in output_rows if r["pair_mapping_status"] == "ready_for_coding"],
        fieldnames,
    )

    summary = {
        "roster_rows": len(roster_rows),
        "manifest_rows": len(manifest_rows),
        "pair_status_counts": dict(Counter(r["pair_mapping_status"] for r in output_rows)),
        "a5_status_counts": dict(Counter(r["a5_mapping_status"] for r in output_rows)),
        "a8_status_counts": dict(Counter(r["a8_mapping_status"] for r in output_rows)),
        "outputs": {
            "strict_source_mapping": str(all_path),
            "ready_source_mapping": str(ready_path),
            "manual_review_required": str(review_path),
        },
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / "summary.json", "w", encoding="utf-8") as handle:
        json.dump(summary, handle, indent=2)
        handle.write("\n")

    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
