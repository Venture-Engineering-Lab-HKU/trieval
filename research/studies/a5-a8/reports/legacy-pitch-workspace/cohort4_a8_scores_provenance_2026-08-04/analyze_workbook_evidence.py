#!/usr/bin/env python3
"""Summarize score structure and provenance-relevant signals in the extracted workbook."""

from __future__ import annotations

import csv
import json
import math
import re
import statistics
import sys
from collections import Counter
from pathlib import Path


EVALUATOR_FILES = {
    "Fanny": "sheet_1_Fanny.csv",
    "Scott": "sheet_2_Scott.csv",
    "Hoss": "sheet_3_Hoss.csv",
}

COMMON_CRITERIA = [
    "novelty",
    "market_gap_realism",
    "early_adopter_clarity",
    "market_attractiveness",
    "solution_quality_fit",
    "launch_readiness",
    "team_potential",
    "investment_interest",
]

GENERIC_OPENING = re.compile(
    r"^(?:great job|good job|good start|well done|excellent|solid|the assignment|your assignment|the project|your project)",
    re.IGNORECASE,
)


def read_csv(path: Path) -> list[list[str]]:
    with path.open(newline="", encoding="utf-8") as handle:
        return list(csv.reader(handle))


def number(value: str) -> int | float | None:
    value = value.strip()
    if not value:
        return None
    parsed = float(value)
    return int(parsed) if parsed.is_integer() else parsed


def normalize_rows(evaluator: str, rows: list[list[str]]) -> list[dict[str, object]]:
    data_rows = rows[2:] if evaluator in {"Fanny", "Hoss"} else rows[1:]
    normalized = []
    for row in data_rows:
        row = row + [""] * (12 - len(row))
        if evaluator in {"Fanny", "Hoss"}:
            scores = {
                "novelty": number(row[3]),
                "market_gap_realism": number(row[4]),
                "early_adopter_clarity": number(row[5]),
                "market_attractiveness": number(row[6]),
                "solution_quality_fit": number(row[7]),
                "launch_readiness": number(row[8]),
                "team_potential": number(row[9]),
                "investment_interest": number(row[10]),
            }
            username = row[2].strip()
        else:
            scores = {
                "novelty": number(row[2]),
                "market_gap_realism": number(row[3]),
                "early_adopter_clarity": number(row[4]),
                "market_attractiveness": number(row[5]),
                "solution_quality_fit": number(row[6]),
                "launch_readiness": number(row[7]),
                "size_growth_competitiveness": number(row[8]),
                "team_potential": number(row[9]),
                "investment_interest": number(row[10]),
            }
            username = ""
        normalized.append({
            "id": number(row[0]),
            "team": row[1].strip(),
            "username": username,
            "scores": scores,
            "comment": row[11].strip(),
        })
    return normalized


def distribution(values: list[float]) -> dict[str, int]:
    counts = Counter(values)
    return {str(key): counts.get(key, 0) for key in sorted(counts)}


def descriptive(values: list[float]) -> dict[str, object]:
    return {
        "count": len(values),
        "min": min(values) if values else None,
        "max": max(values) if values else None,
        "mean": round(statistics.fmean(values), 4) if values else None,
        "median": statistics.median(values) if values else None,
        "population_sd": round(statistics.pstdev(values), 4) if len(values) > 1 else 0,
        "distribution": distribution(values),
    }


def word_count(text: str) -> int:
    return len(re.findall(r"\b[\w’'-]+\b", text, flags=re.UNICODE))


def comment_signals(comments: list[str]) -> dict[str, object]:
    nonblank = [comment for comment in comments if comment]
    word_counts = [word_count(comment) for comment in nonblank]
    exact_duplicates = len(nonblank) - len(set(nonblank))
    starts_generic = [comment for comment in nonblank if GENERIC_OPENING.search(comment)]
    contains_assignment = [comment for comment in nonblank if re.search(r"\bassignment\b", comment, re.IGNORECASE)]
    contains_overall = [comment for comment in nonblank if re.search(r"\boverall\b", comment, re.IGNORECASE)]
    return {
        "comment_count": len(nonblank),
        "blank_comment_count": len(comments) - len(nonblank),
        "exact_duplicate_count": exact_duplicates,
        "average_words": round(statistics.fmean(word_counts), 2) if word_counts else 0,
        "median_words": statistics.median(word_counts) if word_counts else 0,
        "min_words": min(word_counts) if word_counts else 0,
        "max_words": max(word_counts) if word_counts else 0,
        "generic_opening_count": len(starts_generic),
        "generic_opening_rate": round(len(starts_generic) / len(nonblank), 4) if nonblank else 0,
        "mentions_assignment_count": len(contains_assignment),
        "mentions_assignment_rate": round(len(contains_assignment) / len(nonblank), 4) if nonblank else 0,
        "mentions_overall_count": len(contains_overall),
        "mentions_overall_rate": round(len(contains_overall) / len(nonblank), 4) if nonblank else 0,
    }


def evaluator_summary(rows: list[dict[str, object]]) -> dict[str, object]:
    criteria = sorted({criterion for row in rows for criterion in row["scores"]})
    all_scores = [
        float(score)
        for row in rows
        for score in row["scores"].values()
        if score is not None
    ]
    per_criterion = {}
    for criterion in criteria:
        values = [float(row["scores"].get(criterion)) for row in rows if row["scores"].get(criterion) is not None]
        per_criterion[criterion] = descriptive(values)
    ids = [row["id"] for row in rows]
    teams = [row["team"] for row in rows]
    usernames = [row["username"] for row in rows]
    return {
        "team_row_count": len(rows),
        "unique_team_count": len(set(teams)),
        "unique_id_count": len(set(ids)),
        "duplicate_teams": sorted(team for team, count in Counter(teams).items() if count > 1),
        "duplicate_ids": sorted(identifier for identifier, count in Counter(ids).items() if count > 1),
        "ids": ids,
        "criteria": criteria,
        "criterion_count": len(criteria),
        "score_cell_count": len(all_scores),
        "blank_score_cell_count": len(rows) * len(criteria) - len(all_scores),
        "out_of_range_score_count": sum(score < 1 or score > 5 for score in all_scores),
        "score_summary": descriptive(all_scores),
        "criterion_summaries": per_criterion,
        "username_nonblank_count": sum(bool(username) for username in usernames),
        "comment_signals": comment_signals([str(row["comment"]) for row in rows]),
    }


def pairwise_team_checks(data: dict[str, list[dict[str, object]]]) -> list[dict[str, object]]:
    names = list(data)
    checks = []
    for left_index, left in enumerate(names):
        for right in names[left_index + 1:]:
            left_ids = [row["id"] for row in data[left]]
            right_ids = [row["id"] for row in data[right]]
            left_teams = [row["team"] for row in data[left]]
            right_teams = [row["team"] for row in data[right]]
            checks.append({
                "left": left,
                "right": right,
                "same_id_set": set(left_ids) == set(right_ids),
                "same_team_set": set(left_teams) == set(right_teams),
                "same_id_order": left_ids == right_ids,
                "same_team_order": left_teams == right_teams,
                "only_in_left": sorted(set(left_teams) - set(right_teams)),
                "only_in_right": sorted(set(right_teams) - set(left_teams)),
            })
    return checks


def pearson(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) != len(ys) or len(xs) < 2:
        return None
    mean_x = statistics.fmean(xs)
    mean_y = statistics.fmean(ys)
    numerator = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
    denominator = math.sqrt(sum((x - mean_x) ** 2 for x in xs) * sum((y - mean_y) ** 2 for y in ys))
    return round(numerator / denominator, 4) if denominator else None


def common_score_comparisons(data: dict[str, list[dict[str, object]]]) -> list[dict[str, object]]:
    by_evaluator = {
        evaluator: {row["id"]: row for row in rows}
        for evaluator, rows in data.items()
    }
    names = list(data)
    comparisons = []
    for left_index, left in enumerate(names):
        for right in names[left_index + 1:]:
            common_ids = sorted(set(by_evaluator[left]) & set(by_evaluator[right]))
            left_means = []
            right_means = []
            abs_differences = []
            for identifier in common_ids:
                left_scores = [float(by_evaluator[left][identifier]["scores"][criterion]) for criterion in COMMON_CRITERIA]
                right_scores = [float(by_evaluator[right][identifier]["scores"][criterion]) for criterion in COMMON_CRITERIA]
                left_mean = statistics.fmean(left_scores)
                right_mean = statistics.fmean(right_scores)
                left_means.append(left_mean)
                right_means.append(right_mean)
                abs_differences.append(abs(left_mean - right_mean))
            comparisons.append({
                "left": left,
                "right": right,
                "team_count": len(common_ids),
                "pearson_team_mean_scores": pearson(left_means, right_means),
                "mean_absolute_difference_team_mean_scores": round(statistics.fmean(abs_differences), 4),
            })
    return comparisons


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: analyze_workbook_evidence.py EVIDENCE_DIR OUTPUT_JSON", file=sys.stderr)
        return 2
    evidence_dir = Path(sys.argv[1]).resolve()
    output_path = Path(sys.argv[2]).resolve()
    normalized = {
        evaluator: normalize_rows(evaluator, read_csv(evidence_dir / filename))
        for evaluator, filename in EVALUATOR_FILES.items()
    }
    result = {
        "scope": {
            "evaluators": list(normalized),
            "common_score_criteria": COMMON_CRITERIA,
            "note": "Scott has one additional numeric field, size_growth_competitiveness.",
        },
        "evaluators": {
            evaluator: evaluator_summary(rows)
            for evaluator, rows in normalized.items()
        },
        "cross_evaluator_team_checks": pairwise_team_checks(normalized),
        "cross_evaluator_common_score_comparisons": common_score_comparisons(normalized),
        "totals": {
            "evaluator_team_records": sum(len(rows) for rows in normalized.values()),
            "unique_teams": len(set().union(*({row["team"] for row in rows} for rows in normalized.values()))),
            "score_cells": sum(
                summary["score_cell_count"]
                for summary in (evaluator_summary(rows) for rows in normalized.values())
            ),
            "comments": sum(bool(row["comment"]) for rows in normalized.values() for row in rows),
        },
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
