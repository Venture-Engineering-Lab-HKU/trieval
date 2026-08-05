#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path

from openpyxl import load_workbook


REPO_ROOT = Path(__file__).resolve().parents[5]
SOURCE_ROOT = Path(os.environ.get("TRIEVAL_A5_A8_WORKSPACE", REPO_ROOT / "data/raw/a5-a8"))
WORKBOOK_PATH = SOURCE_ROOT / "Pitch_deck_159_emotion_narrative_clean_submission.xlsx"

DEFAULT_PAIR_IDS = [
    "C3-035",
    "C3-027",
    "Cohort_1_12",
    "C4_034",
    "C2-07",
]


def clean_text(value: object) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value).replace("\u00a0", " ")).strip()


def join_parts(row: dict[str, object], prefix: str) -> str:
    columns = [f"{prefix}_raw_text_part_1", f"{prefix}_raw_text_part_2", f"{prefix}_raw_text_part_3"]
    return " ".join(clean_text(row.get(column)) for column in columns if clean_text(row.get(column))).strip()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--max-chars", type=int, default=6500)
    parser.add_argument("--pair-id", action="append", dest="pair_ids")
    args = parser.parse_args()

    pair_ids = args.pair_ids or DEFAULT_PAIR_IDS
    workbook = load_workbook(WORKBOOK_PATH, read_only=True, data_only=True)
    worksheet = workbook["Final_159"]
    rows = worksheet.iter_rows(values_only=True)
    headers = [clean_text(value) for value in next(rows)]
    by_id = {}
    for values in rows:
        row = dict(zip(headers, values))
        by_id[clean_text(row.get("pair_id"))] = row

    pitches = []
    for pair_id in pair_ids:
        row = by_id[pair_id]
        text = join_parts(row, "A8")
        truncated = len(text) > args.max_chars
        pitches.append(
            {
                "pair_id": pair_id,
                "team_name": clean_text(row.get("team_name")),
                "a5_narrative": clean_text(row.get("A5_narrative_style")),
                "a8_narrative": clean_text(row.get("A8_narrative_style")),
                "a5_tone": clean_text(row.get("A5_emotional_tone")),
                "a8_tone": clean_text(row.get("A8_emotional_tone")),
                "text_chars_full": len(text),
                "text_chars_sent": min(len(text), args.max_chars),
                "truncated": truncated,
                "a8_text": text[: args.max_chars],
            }
        )

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(
            {
                "source_workbook": str(WORKBOOK_PATH),
                "max_chars": args.max_chars,
                "pitches": pitches,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print(json.dumps({"out": str(args.out), "pitch_count": len(pitches), "max_chars": args.max_chars}, indent=2))


if __name__ == "__main__":
    main()
