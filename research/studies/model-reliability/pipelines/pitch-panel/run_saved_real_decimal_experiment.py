"""Compare whole and one-decimal displays on saved real-source score rows.

This provider-free diagnostic reuses the exact pre-round totals produced by the
accepted multi-facet formula. It changes display precision only; it does not add
evidence, change a judge profile, or substitute for a fresh ten-PDF run.
"""
from __future__ import annotations

import argparse
import json
import statistics
from collections import Counter, defaultdict
from datetime import datetime, timezone
from itertools import combinations
from pathlib import Path

import compare_algorithms as core
import full_rubric_benchmark as full
import run_decimal_precision_experiment as precision
import run_full_product_acceptance as acceptance


ROOT = full.OUTPUT / "saved-real-decimal-experiment"
DEFAULT_SOURCE = full.OUTPUT / (
    "saved-real-evidence-v2-rescore/20261018T065731524871Z"
)


def distribution(values: list[float | int]) -> dict:
    counts = Counter(values)
    return {
        "count": len(values),
        "counts": {
            (f"{value:.1f}" if isinstance(value, float) else str(value)): counts[value]
            for value in sorted(counts)
        },
        "distinct_values": len(counts),
        "minimum": min(values),
        "maximum": max(values),
        "largest_exact_score_fraction": round(max(counts.values()) / len(values), 4),
    }


def repeat_summary(rows: list[dict], field: str) -> dict:
    series = defaultdict(list)
    for row in rows:
        series[(row["case"], row["judge"], row["group"])].append(row[field])
    spreads = [round(max(values) - min(values), 1) for values in series.values()]
    return {
        "series": len(series),
        "exact_repeat_fraction": round(sum(spread == 0 for spread in spreads) / len(spreads), 4),
        "median_spread": statistics.median(spreads),
        "p90_spread": acceptance.percentile(spreads, .9),
        "maximum_spread": max(spreads),
    }


def comparison(rows: list[dict]) -> dict:
    groups = defaultdict(list)
    for row in rows:
        groups[(row["case"], row["repeat"], row["group"])].append(row)
    pairs = [pair for group in groups.values() for pair in combinations(group, 2)]
    whole_ties = sum(left["whole_score"] == right["whole_score"] for left, right in pairs)
    decimal_ties = sum(left["decimal_score"] == right["decimal_score"] for left, right in pairs)
    split_ties = sum(
        left["whole_score"] == right["whole_score"]
        and left["decimal_score"] != right["decimal_score"]
        for left, right in pairs
    )
    inversions = sum(
        (left["raw_score"] - right["raw_score"])
        * (left["decimal_score"] - right["decimal_score"]) < 0
        for left, right in pairs
    )
    whole_values = [row["whole_score"] for row in rows]
    decimal_values = [row["decimal_score"] for row in rows]
    bin_mismatches = [
        row for row in rows
        if precision.whole_number(row["decimal_score"]) != row["whole_score"]
    ]
    return {
        "judge_pairs_within_case_repeat_category": len(pairs),
        "whole": {**distribution(whole_values), "tied_pairs": whole_ties},
        "one_decimal": {**distribution(decimal_values), "tied_pairs": decimal_ties},
        "whole_number_ties_split_by_decimal": split_ties,
        "tie_reduction_fraction": round((whole_ties - decimal_ties) / whole_ties, 4),
        "rank_inversions": inversions,
        "authoritative_whole_score_preserved": all(
            row["category_score"] == row["whole_score"] for row in rows
        ),
        "decimal_re_round_disagreement_count": len(bin_mismatches),
        "decimal_re_round_disagreement_fraction": round(len(bin_mismatches) / len(rows), 4),
        "audit_precision_note": precision.AUDIT_PRECISION_NOTE,
        "whole_repeatability": repeat_summary(rows, "whole_score"),
        "decimal_repeatability": repeat_summary(rows, "decimal_score"),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    args = parser.parse_args()
    source = args.source.resolve()
    bundle = core.read_json(source / "bundle.json")
    source_summary = core.read_json(source / "summary.json")
    calibration = core.read_json(Path(__file__).with_name("multifacet-score-calibration.json"))
    minimum = calibration["score_scale"]["minimum"]
    maximum = calibration["score_scale"]["maximum"]

    rows = []
    for row in bundle["rows"]:
        components = row["answer"]["score_components"]
        display = precision.display_scores(
            components["pre_round_total"], minimum, maximum,
            components["evidence_ceiling"],
        )
        if display["category_score"] != row["score"]:
            raise ValueError("Saved score differs from authoritative raw-score derivation")
        rows.append({
            "case": row["case"],
            "repeat": row["repeat"],
            "judge": row["judge"],
            "group": row["group"],
            "whole_score": row["score"],
            "decimal_score": display["audit_pre_round_score"],
            **display,
            "raw_score": components["pre_round_total"],
            "evidence_ceiling": components["evidence_ceiling"],
        })

    per_case = {
        case: comparison([row for row in rows if row["case"] == case])
        for case in source_summary["cases"]
    }
    summary = {
        "status": "completed_provider_free_precision_diagnostic",
        "provider_calls": 0,
        "source": str(source.relative_to(core.ROOT)),
        "source_bundle_sha256": core.digest((source / "bundle.json").read_bytes()),
        "cases": source_summary["cases"],
        "repeats": source_summary["repeats"],
        "score_rows": len(rows),
        "all_cases": comparison(rows),
        "per_case": per_case,
        "decision": {
            "recommended_primary_display": "whole_numbers",
            "recommended_audit_display": "one_decimal",
            "readiness_conclusion_changed": False,
            "reason": (
                "Decimals expose pre-existing calculation differences and split ties, "
                "but they add no evidence or judge-personality signal and can make "
                "repeat movement look more precise than the underlying 0-4 anchors justify."
            ),
        },
        "limitations": [
            "This reuses historical real-source evidence for CloudQuill and Goodybag.",
            "It is not a fresh ten-PDF semantic evaluation.",
            "Goodybag is a saved video source.",
            "There are no qualified-human reference labels.",
        ],
    }
    folder = ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True)
    (folder / "plan.json").write_text(json.dumps({
        "source": str(source.relative_to(core.ROOT)),
        "source_bundle_sha256": summary["source_bundle_sha256"],
        "runner_sha256": core.digest(Path(__file__).read_bytes()),
        "provider_calls": 0,
        "precision": 1,
    }, indent=2) + "\n")
    (folder / "bundle.json").write_text(json.dumps({"rows": rows}, indent=2) + "\n")
    (folder / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    (ROOT / "latest.json").write_text(json.dumps({
        "run": str(folder.relative_to(core.ROOT))
    }, indent=2) + "\n")
    print(json.dumps(summary, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
