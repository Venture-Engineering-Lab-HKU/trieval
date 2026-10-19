"""Compare whole-number and one-decimal displays for the accepted score run.

This is deliberately provider-free. It uses the accepted run's stored pre-round
totals, applies the same evidence ceiling, and changes only the final display
precision. The experiment therefore measures tie-breaking and apparent precision;
it does not introduce new judge opinions or new evidence.
"""
from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from itertools import combinations
from pathlib import Path

import compare_algorithms as core
import full_rubric_benchmark as full


ROOT = full.OUTPUT / "decimal-precision-experiment"
DEFAULT_CONFIRMATION = full.OUTPUT / (
    "multifacet-score-experiment/20261017T184642345469Z"
)
DEFAULT_PORTFOLIO = full.OUTPUT / (
    "multifacet-calibration-portfolio/20261017T184733203664Z"
)


def one_decimal(raw: float, minimum: int, maximum: int, ceiling: int) -> float:
    bounded = min(Decimal(str(maximum)), Decimal(str(ceiling)), max(
        Decimal(str(minimum)), Decimal(str(raw))
    ))
    return float(bounded.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def whole_number(value: float) -> int:
    return int(Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


AUDIT_PRECISION_NOTE = (
    "Audit value only. Do not round it to derive category_score; both values "
    "are independently derived from the bounded pre-round total."
)


def display_scores(raw: float, minimum: int, maximum: int, ceiling: int) -> dict:
    """Return the authoritative integer and optional audit decimal from raw."""
    bounded = min(Decimal(str(maximum)), Decimal(str(ceiling)), max(
        Decimal(str(minimum)), Decimal(str(raw))
    ))
    return {
        "category_score": int(bounded.quantize(Decimal("1"), rounding=ROUND_HALF_UP)),
        "audit_pre_round_score": float(
            bounded.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
        ),
        "audit_precision_note": AUDIT_PRECISION_NOTE,
    }


def exact_counts(values: list[float | int]) -> dict[str, int]:
    counts = Counter(values)
    return {
        (f"{value:.1f}" if isinstance(value, float) else str(value)): counts[value]
        for value in sorted(counts)
    }


def category_comparison(rows: list[dict]) -> dict:
    whole_values = [row["whole_score"] for row in rows]
    decimal_values = [row["decimal_score"] for row in rows]
    pairs = list(combinations(rows, 2))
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
    return {
        "judge_count": len(rows),
        "pair_count": len(pairs),
        "whole": {
            "counts": exact_counts(whole_values),
            "distinct_values": len(set(whole_values)),
            "range": round(max(whole_values) - min(whole_values), 1),
            "largest_exact_score_share": round(max(Counter(whole_values).values()) / len(rows), 4),
            "tied_pairs": whole_ties,
        },
        "one_decimal": {
            "counts": exact_counts(decimal_values),
            "distinct_values": len(set(decimal_values)),
            "range": round(max(decimal_values) - min(decimal_values), 1),
            "largest_exact_score_share": round(max(Counter(decimal_values).values()) / len(rows), 4),
            "tied_pairs": decimal_ties,
        },
        "whole_number_ties_split_by_decimal": split_ties,
        "rank_inversions": inversions,
    }


def add_decimal_fields(row: dict, minimum: int, maximum: int, *, portfolio: bool = False) -> dict:
    components = row["score_components"] if portfolio else row["answer"]["score_components"]
    raw = components["pre_round_total"]
    ceiling = components["evidence_ceiling"]
    display = display_scores(raw, minimum, maximum, ceiling)
    if display["category_score"] != row["score"]:
        raise ValueError("Stored category score differs from authoritative raw-score derivation")
    return {
        "judge": row["judge"],
        "group": row["group"],
        "whole_score": row["score"],
        "decimal_score": display["audit_pre_round_score"],
        **display,
        "raw_score": raw,
        "evidence_ceiling": ceiling,
        **({
            "case": row["case"],
            "case_index": row["case_index"],
        } if portfolio else {"repeat": row["repeat"]}),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirmation", type=Path, default=DEFAULT_CONFIRMATION)
    parser.add_argument("--portfolio", type=Path, default=DEFAULT_PORTFOLIO)
    args = parser.parse_args()

    calibration = core.read_json(Path(__file__).with_name("multifacet-score-calibration.json"))
    minimum = calibration["score_scale"]["minimum"]
    maximum = calibration["score_scale"]["maximum"]
    accepted_bundle = core.read_json(args.confirmation / "bundle.json")
    portfolio_bundle = core.read_json(args.portfolio / "bundle.json")

    rows = [add_decimal_fields(row, minimum, maximum) for row in accepted_bundle["rows"]]
    portfolio_rows = [
        add_decimal_fields(row, minimum, maximum, portfolio=True)
        for row in portfolio_bundle["rows"]
    ]
    first_repeat = [row for row in rows if row["repeat"] == 0]
    by_group: dict[str, list[dict]] = defaultdict(list)
    for row in first_repeat:
        by_group[row["group"]].append(row)

    whole_values = [row["whole_score"] for row in first_repeat]
    decimal_values = [row["decimal_score"] for row in first_repeat]
    all_pairs = [pair for group_rows in by_group.values() for pair in combinations(group_rows, 2)]
    whole_ties = sum(left["whole_score"] == right["whole_score"] for left, right in all_pairs)
    decimal_ties = sum(left["decimal_score"] == right["decimal_score"] for left, right in all_pairs)
    split_ties = sum(
        left["whole_score"] == right["whole_score"]
        and left["decimal_score"] != right["decimal_score"]
        for left, right in all_pairs
    )

    repeated: dict[tuple[str, str], set[float]] = defaultdict(set)
    for row in rows:
        repeated[(row["judge"], row["group"])].add(row["decimal_score"])
    decimal_repeat_drift = max(len(values) - 1 for values in repeated.values())

    portfolio_series: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for row in portfolio_rows:
        portfolio_series[(row["judge"], row["group"])].append(row)
    monotonic = 0
    for series in portfolio_series.values():
        values = [item["decimal_score"] for item in sorted(series, key=lambda item: item["case_index"])]
        monotonic += all(left <= right for left, right in zip(values, values[1:]))

    authoritative_preserved = all(
        row["category_score"] == row["whole_score"] for row in rows
    )
    portfolio_authoritative_preserved = all(
        row["category_score"] == row["whole_score"] for row in portfolio_rows
    )
    decimal_re_round_disagreements = sum(
        whole_number(row["decimal_score"]) != row["category_score"] for row in rows
    )
    summary = {
        "method": "same accepted pre-round totals, clamped to the same ceiling, rounded half-up to one decimal",
        "mixed_deck": {
            "score_count": len(first_repeat),
            "judge_pairs_within_categories": len(all_pairs),
            "whole": {
                "counts": exact_counts(whole_values),
                "distinct_values": len(set(whole_values)),
                "largest_exact_score_share": round(max(Counter(whole_values).values()) / len(first_repeat), 4),
                "tied_pairs": whole_ties,
            },
            "one_decimal": {
                "counts": exact_counts(decimal_values),
                "distinct_values": len(set(decimal_values)),
                "largest_exact_score_share": round(max(Counter(decimal_values).values()) / len(first_repeat), 4),
                "tied_pairs": decimal_ties,
            },
            "whole_number_ties_split_by_decimal": split_ties,
            "tie_reduction_fraction": round((whole_ties - decimal_ties) / whole_ties, 4),
            "authoritative_whole_score_preserved": authoritative_preserved,
            "decimal_re_round_disagreement_count": decimal_re_round_disagreements,
            "audit_precision_note": AUDIT_PRECISION_NOTE,
            "decimal_repeat_drift": decimal_repeat_drift,
            "category_comparisons": {
                group: category_comparison(group_rows)
                for group, group_rows in sorted(by_group.items())
            },
        },
        "ordered_control_portfolio": {
            "score_count": len(portfolio_rows),
            "one_decimal_counts": exact_counts([row["decimal_score"] for row in portfolio_rows]),
            "one_decimal_distinct_values": len({row["decimal_score"] for row in portfolio_rows}),
            "minimum": min(row["decimal_score"] for row in portfolio_rows),
            "maximum": max(row["decimal_score"] for row in portfolio_rows),
            "monotonic_series": monotonic,
            "series_count": len(portfolio_series),
            "authoritative_whole_score_preserved": portfolio_authoritative_preserved,
        },
        "decision": {
            "recommended_primary_display": "whole_numbers",
            "recommended_audit_display": "one_decimal",
            "reason": (
                "One decimal exposes pre-existing differences and splits whole-number ties, "
                "but adds no evidence or personality signal. Use whole numbers as the product "
                "judgment and expose one decimal only as an optional audit view."
            ),
        },
    }

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    output = ROOT / timestamp
    output.mkdir(parents=True)
    plan = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "confirmation": str(args.confirmation.relative_to(core.ROOT)),
        "portfolio": str(args.portfolio.relative_to(core.ROOT)),
        "provider_calls": 0,
        "precision": 1,
    }
    (output / "plan.json").write_text(json.dumps(plan, indent=2) + "\n")
    (output / "bundle.json").write_text(json.dumps({
        "rows": rows,
        "portfolio_rows": portfolio_rows,
    }, indent=2) + "\n")
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    ROOT.mkdir(parents=True, exist_ok=True)
    (ROOT / "latest.json").write_text(json.dumps({
        "run": str(output.relative_to(core.ROOT)),
        "summary": summary,
    }, indent=2) + "\n")
    print(json.dumps({"output": str(output), **summary["mixed_deck"], "decision": summary["decision"]}, indent=2))


if __name__ == "__main__":
    main()
