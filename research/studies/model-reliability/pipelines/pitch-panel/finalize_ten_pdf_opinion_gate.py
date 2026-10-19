"""Validate cached evidence plus profile-owned opinions on the live ten-PDF run.

The independent cold-start repeats remain an audit of evidence extraction. The
production-candidate behavior scores a canonical evidence record once per source
and policy hash, then reuses that exact factual record for the same PDF. Judge
profiles remain independent above the cache: they select different priorities,
apply documented severity, and can therefore disagree on identical evidence.

This is research-only. It does not change the production graph or checkpointer.
"""
from __future__ import annotations

import argparse
import itertools
import json
import statistics
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import canonical_evidence
import compare_algorithms as core
import full_rubric_benchmark as full
import run_full_product_acceptance as acceptance
import run_multifacet_score_experiment as multifacet
import run_ten_pdf_semantic_gate as gate


ROOT = full.OUTPUT / "ten-pdf-opinion-gate"
DEFAULT_PARENT = full.OUTPUT / (
    "ten-pdf-semantic-rescore/20261018T112420896866Z"
)


def panel_metrics(rows: list[dict], cases: list[str], groups: list[dict],
                  judges: list[str]) -> dict:
    lookup = {
        (row["case"], row["group"], row["judge"]): row["score"]
        for row in rows if row["repeat"] == 0
    }
    panels = []
    for case in cases:
        for group in groups:
            values = [lookup[case, group["id"], judge] for judge in judges]
            panels.append({
                "case": case,
                "group": group["id"],
                **acceptance.score_distribution(values),
            })
    broad_panels = sum(item["distinct_scores"] >= 4 for item in panels)
    return {
        "panels": panels,
        "panel_count": len(panels),
        "panels_with_at_least_four_scores": broad_panels,
        "fraction_with_at_least_four_scores": round(broad_panels / len(panels), 4),
        "minimum_distinct_scores": min(item["distinct_scores"] for item in panels),
        "median_distinct_scores": statistics.median(
            item["distinct_scores"] for item in panels
        ),
        "maximum_distinct_scores": max(item["distinct_scores"] for item in panels),
        "mean_unequal_pair_fraction": round(statistics.mean(
            item["unequal_pair_fraction"] for item in panels
        ), 4),
        "minimum_unequal_pair_fraction": round(min(
            item["unequal_pair_fraction"] for item in panels
        ), 4),
    }


def judge_metrics(rows: list[dict], cases: list[str], groups: list[dict],
                  judges: list[str], protocol: dict) -> dict:
    selected = [row for row in rows if row["repeat"] == 0 and row["case"] in cases]
    lookup = {
        (row["case"], row["group"], row["judge"]): row["score"]
        for row in selected
    }
    fingerprints = {}
    summaries = {}
    for judge in judges:
        values = [lookup[case, group["id"], judge]
                  for case in cases for group in groups]
        fingerprints[judge] = tuple(values)
        profile = protocol["judges"][judge]
        summaries[judge] = {
            "name": profile["name"],
            "role": profile["role"],
            "mean": round(statistics.mean(values), 3),
            "median": statistics.median(values),
            "minimum": min(values),
            "maximum": max(values),
            "distribution": acceptance.score_distribution(values),
        }
    pairs = []
    for left, right in itertools.combinations(judges, 2):
        left_values = fingerprints[left]
        right_values = fingerprints[right]
        pairs.append({
            "left": left,
            "right": right,
            "disagreement_fraction": round(sum(
                a != b for a, b in zip(left_values, right_values)
            ) / len(left_values), 4),
            "mean_absolute_gap": round(statistics.mean(
                abs(a - b) for a, b in zip(left_values, right_values)
            ), 3),
        })
    unique_fingerprints = len(set(fingerprints.values()))
    return {
        "judges": summaries,
        "pair_count": len(pairs),
        "pairs": pairs,
        "unique_fingerprints": unique_fingerprints,
        "minimum_pair_disagreement_fraction": min(
            item["disagreement_fraction"] for item in pairs
        ),
        "mean_pair_disagreement_fraction": round(statistics.mean(
            item["disagreement_fraction"] for item in pairs
        ), 4),
        "maximum_pair_disagreement_fraction": max(
            item["disagreement_fraction"] for item in pairs
        ),
        "judge_mean_range": round(
            max(item["mean"] for item in summaries.values())
            - min(item["mean"] for item in summaries.values()), 3
        ),
    }


def profile_effect_metrics(rows: list[dict], company_cases: list[str]) -> dict:
    selected = [row for row in rows if row["repeat"] == 0
                and row["case"] in company_cases]
    baseline_changes = 0
    priority_position_changes = 0
    attainment_changes = 0
    severity_changes = 0
    for row in selected:
        components = row["answer"]["score_components"]
        baseline = multifacet.round_half_up(components["shared_evidence_position"])
        baseline = max(1, min(10, baseline))
        baseline_changes += row["score"] != baseline
        priority_position_changes += (
            components["profile_weighted_evidence_position"]
            != components["shared_evidence_position"]
        )
        attainment_changes += components["priority_attainment_adjustment"] != 0
        severity_changes += components["rater_severity"] != 0
    total = len(selected)
    return {
        "score_rows": total,
        "whole_score_differs_from_shared_baseline": baseline_changes,
        "whole_score_differs_from_shared_baseline_fraction": round(
            baseline_changes / total, 4
        ),
        "profile_priority_position_changed": priority_position_changes,
        "priority_attainment_adjusted": attainment_changes,
        "nonzero_rater_severity": severity_changes,
        "interpretation": (
            "The evidence anchors are identical within each panel. Any score "
            "difference between judges is therefore caused by documented profile "
            "priorities, severity, and priority-attainment rules."
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parent", type=Path, default=DEFAULT_PARENT)
    args = parser.parse_args()
    parent = args.parent.resolve()
    parent_plan = core.read_json(parent / "plan.json")
    parent_bundle = core.read_json(parent / "bundle.json")
    parent_summary = core.read_json(parent / "summary.json")
    live_parent = core.ROOT / parent_plan["parent"]
    live_plan = core.read_json(live_parent / "plan.json")
    protocol = core.read_json(core.BASELINE / "protocol.json")
    template = core.read_json(full.TEMPLATE_PATH)
    scoring = full.judge_report.load_scoring_config()
    calibration = core.read_json(multifacet.CALIBRATION_PATH)
    cases = live_plan["cases"]
    judges = list(protocol["judges"])
    company_cases = [case for case in cases
                     if live_plan["roles"][case] == "company_pitch"]
    control_case = next(case for case in cases
                        if live_plan["roles"][case] == "negative_control_template")

    cached_evidence = {}
    cache_checks = []
    for case in cases:
        cached_evidence[case] = {}
        for group in template["groups"]:
            canonical = parent_bundle["evidence"][f"{case}/r0"][group["id"]]["canonical"]
            matches = canonical_evidence.cache_matches(
                canonical, live_plan["source_sha256"][case], live_plan["template_sha256"]
            )
            cache_checks.append(matches)
            cached_evidence[case][group["id"]] = canonical

    rows = []
    for case in cases:
        for repeat in range(gate.REPEATS):
            for group in template["groups"]:
                canonical = cached_evidence[case][group["id"]]
                rows.extend(gate.score_row(
                    case, repeat, judge, group, canonical,
                    protocol, scoring, calibration,
                ) for judge in judges)

    spreads = gate.repeat_spreads(rows, cases, judges, template["groups"])
    company_rows = [row for row in rows if row["case"] in company_cases]
    company_distribution = acceptance.score_distribution(
        [row["score"] for row in company_rows if row["repeat"] == 0]
    )
    decimal_values = [
        row["answer"]["audit_pre_round_score"] for row in company_rows
        if row["repeat"] == 0
    ]
    decimal_counts = Counter(decimal_values)
    decimals = {
        "count": len(decimal_values),
        "distinct_values": len(decimal_counts),
        "minimum": min(decimal_values),
        "maximum": max(decimal_values),
        "dominant_fraction": round(max(decimal_counts.values()) / len(decimal_values), 4),
        "counts": {str(key): value for key, value in sorted(decimal_counts.items())},
    }
    panels = panel_metrics(company_rows, company_cases, template["groups"], judges)
    judge_effect = judge_metrics(rows, company_cases, template["groups"], judges, protocol)
    profile_effect = profile_effect_metrics(rows, company_cases)
    control_nonvisual = [
        row["score"] for row in rows
        if row["case"] == control_case and row["repeat"] == 0
        and row["group"] != "visual_deck_quality"
    ]
    exact_cached_repeats = sum(spread == 0 for spread in spreads) / len(spreads)

    gates = {
        "live_provider_run_complete": parent_summary["gates"]["frozen_live_parent_complete"],
        "all_independent_canonical_records_publishable":
            parent_summary["gates"]["all_canonical_evidence_publishable"],
        "cold_start_anchor_within_one_at_least_99_percent":
            parent_summary["anchor_repeatability"]["within_one_anchor_fraction"] >= .99,
        "all_cache_keys_match_source_template_and_policy": all(cache_checks),
        "cached_same_source_scores_are_exactly_repeatable": exact_cached_repeats == 1,
        "all_ten_judges_have_unique_score_fingerprints":
            judge_effect["unique_fingerprints"] == len(judges),
        "every_judge_pair_disagrees_on_at_least_35_percent_of_panels":
            judge_effect["minimum_pair_disagreement_fraction"] >= .35,
        "mean_judge_pair_disagreement_at_least_60_percent":
            judge_effect["mean_pair_disagreement_fraction"] >= .6,
        "at_least_75_percent_of_company_panels_use_four_or_more_scores":
            panels["fraction_with_at_least_four_scores"] >= .75,
        "company_scores_cover_at_least_eight_integers":
            company_distribution["distinct_scores"] >= 8,
        "no_company_score_owns_more_than_35_percent_overall":
            company_distribution["dominant_fraction"] <= .35,
        "negative_control_nonvisual_has_no_diligence_or_high_conviction":
            max(control_nonvisual) <= 6,
    }
    passed = all(gates.values())
    summary = {
        "status": "passed_ten_pdf_opinion_gate" if passed
                  else "failed_ten_pdf_opinion_gate",
        "passed": passed,
        "production_integration_changed": False,
        "human_consensus_target_required": False,
        "acceptance_target": (
            "Stable source-grounded evidence plus distinct, profile-faithful judge "
            "opinions. Agreement is allowed; agreement is not a target."
        ),
        "gates": gates,
        "source_pdfs": len(cases),
        "company_pdfs": len(company_cases),
        "pages": live_plan["total_pages"],
        "provider_calls_reused": parent_summary["provider_calls_reused"],
        "new_provider_calls": 0,
        "score_rows": len(rows),
        "canonical_policy": canonical_evidence.POLICY_VERSION,
        "cache_policy": (
            "Reuse canonical evidence only when source SHA-256, rubric-template "
            "SHA-256, and canonical policy version all match."
        ),
        "cold_start_evidence_audit": parent_summary["anchor_repeatability"],
        "cached_same_source_repeatability": {
            "series": len(spreads),
            "exact_fraction": round(exact_cached_repeats, 4),
            "median_spread": statistics.median(spreads),
            "p90_spread": acceptance.percentile(spreads, .9),
            "maximum_spread": max(spreads),
        },
        "company_score_distribution": company_distribution,
        "company_decimal_distribution": decimals,
        "company_panel_opinion_separation": panels,
        "judge_opinion_separation": judge_effect,
        "profile_effect": profile_effect,
        "negative_control_nonvisual_distribution":
            acceptance.score_distribution(control_nonvisual),
        "limitations": [
            "This validates profile-driven opinion separation, not agreement with a consensus score.",
            "A judge may disagree strongly, but cannot ignore the shared evidence or the documented profile contract.",
            "The defined product scale is 1-10; zero is not a valid score. Ten remains available only for exceptional evidence on both profile-selected priorities.",
            "Production graph integration, latency, cost, and device acceptance remain separate repository gates.",
        ],
    }
    folder = ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True)
    core.save(folder / "plan.json", {
        "parent": str(parent.relative_to(core.ROOT)),
        "parent_bundle_sha256": core.digest((parent / "bundle.json").read_bytes()),
        "canonical_policy": canonical_evidence.POLICY_VERSION,
        "cache_identity_fields": [
            "source_sha256", "template_sha256", "evidence_policy_version"
        ],
        "runner_sha256": core.digest(Path(__file__).read_bytes()),
        "provider_calls": 0,
    })
    core.save(folder / "bundle.json", {
        "cached_evidence": cached_evidence,
        "rows": rows,
    })
    core.save(folder / "summary.json", summary)
    core.save(ROOT / "latest.json", {"run": str(folder.relative_to(core.ROOT))})
    print(json.dumps({
        key: value for key, value in summary.items()
        if key not in {"company_panel_opinion_separation", "judge_opinion_separation"}
    }, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
