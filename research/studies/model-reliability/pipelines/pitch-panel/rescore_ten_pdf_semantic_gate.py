"""Recanonicalize the frozen ten-PDF live passes without provider calls."""
from __future__ import annotations

import argparse
import json
import statistics
from datetime import datetime, timezone
from pathlib import Path

import canonical_evidence
import compare_algorithms as core
import full_rubric_benchmark as full
import run_full_product_acceptance as acceptance
import run_multifacet_score_experiment as multifacet
import run_ten_pdf_semantic_gate as gate


ROOT = full.OUTPUT / "ten-pdf-semantic-rescore"
DEFAULT_PARENT = full.OUTPUT / (
    "ten-pdf-semantic-gate/20261018T104018213856Z"
)


def repeat_anchor_metrics(evidence: dict, cases: list[str], groups: list[dict]) -> dict:
    deltas = []
    for case in cases:
        for group in groups:
            left = evidence[f"{case}/r0"][group["id"]]["canonical"]
            right = evidence[f"{case}/r1"][group["id"]]["canonical"]
            for criterion in group["criteria"]:
                criterion_id = criterion["id"]
                def level(record):
                    item = next(value for value in record["criteria"]
                                if value["criterion_id"] == criterion_id)
                    return item["decision"]["level"]
                deltas.append(abs(level(left) - level(right)))
    return {
        "criterion_pairs": len(deltas),
        "exact_fraction": round(sum(delta == 0 for delta in deltas) / len(deltas), 4),
        "within_one_anchor_fraction": round(
            sum(delta <= 1 for delta in deltas) / len(deltas), 4
        ),
        "maximum_anchor_delta": max(deltas),
        "delta_counts": {str(delta): deltas.count(delta) for delta in sorted(set(deltas))},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parent", type=Path, default=DEFAULT_PARENT)
    args = parser.parse_args()
    parent = args.parent.resolve()
    parent_plan = core.read_json(parent / "plan.json")
    parent_bundle = core.read_json(parent / "bundle.json")
    protocol = core.read_json(core.BASELINE / "protocol.json")
    template = core.read_json(full.TEMPLATE_PATH)
    scoring = full.judge_report.load_scoring_config()
    calibration = core.read_json(multifacet.CALIBRATION_PATH)
    cases = parent_plan["cases"]
    judges = list(protocol["judges"])

    evidence = {}
    for run_key, groups in parent_bundle["evidence"].items():
        case = run_key.split("/r", 1)[0]
        evidence[run_key] = {}
        for group in template["groups"]:
            source_item = groups[group["id"]]
            record = canonical_evidence.canonicalize(
                source_item["passes"],
                [criterion["id"] for criterion in group["criteria"]],
                parent_plan["source_sha256"][case],
                parent_plan["template_sha256"],
            )
            evidence[run_key][group["id"]] = {
                "passes": source_item["passes"],
                "canonical": record,
            }

    rows = []
    for case in cases:
        for repeat in range(gate.REPEATS):
            for group in template["groups"]:
                record = evidence[f"{case}/r{repeat}"][group["id"]]["canonical"]
                rows.extend(gate.score_row(
                    case, repeat, judge, group, record, protocol, scoring, calibration
                ) for judge in judges)

    company_cases = [case for case in cases
                     if parent_plan["roles"][case] == "company_pitch"]
    control_case = next(case for case in cases
                        if parent_plan["roles"][case] == "negative_control_template")
    company_rows = [row for row in rows if row["case"] in company_cases]
    diversity = gate.panel_diversity(company_rows, company_cases, template["groups"])
    spreads = gate.repeat_spreads(rows, cases, judges, template["groups"])
    anchor_metrics = repeat_anchor_metrics(evidence, cases, template["groups"])
    canonical_records = [
        item["canonical"] for groups in evidence.values() for item in groups.values()
    ]
    criteria = [criterion for record in canonical_records for criterion in record["criteria"]]
    control_nonvisual = [
        row["score"] for row in rows
        if row["case"] == control_case and row["group"] != "visual_deck_quality"
        and row["score"] is not None
    ]
    gates = {
        "frozen_live_parent_complete": len(parent_bundle["calls"])
            == parent_plan["expected_provider_calls"]
            and all(call.get("status") == "complete" for call in parent_bundle["calls"]),
        "all_canonical_evidence_publishable": len(canonical_records) == 100
            and all(record["publishable"] for record in canonical_records),
        "all_score_rows_available": len(rows) == parent_plan["expected_score_rows"]
            and all(row["score"] is not None for row in rows),
        "exact_anchor_repeat_fraction_at_least_80_percent":
            anchor_metrics["exact_fraction"] >= .8,
        "anchor_repeat_within_one_at_least_99_percent":
            anchor_metrics["within_one_anchor_fraction"] >= .99,
        "p90_same_judge_repeat_spread_at_most_one": bool(spreads)
            and acceptance.percentile(spreads, .9) <= 1,
        "maximum_same_judge_repeat_spread_at_most_two": bool(spreads)
            and max(spreads) <= 2,
        "company_panels_use_at_least_four_scores": diversity["minimum_distinct_scores"] >= 4,
        "company_panels_avoid_single_score_dominance": diversity["maximum_dominant_fraction"] <= .4,
        "company_panels_avoid_adjacent_pair_collapse": diversity["maximum_adjacent_pair_fraction"] <= .7,
        "negative_control_nonvisual_has_no_diligence_or_high_conviction":
            bool(control_nonvisual) and max(control_nonvisual) <= 6,
    }
    summary = {
        "status": "passed_ten_pdf_opinionated_score_gate" if all(gates.values())
                  else "failed_ten_pdf_opinionated_score_gate",
        "passed": all(gates.values()),
        "owner_acceptance_target": (
            "No consensus or human target score. Each judge must remain source-grounded, "
            "profile-faithful, independent, and numerically distinguishable when its "
            "documented priorities make the same evidence matter differently."
        ),
        "human_score_matching_required": False,
        "gates": gates,
        "parent": str(parent.relative_to(core.ROOT)),
        "parent_bundle_sha256": core.digest((parent / "bundle.json").read_bytes()),
        "provider_calls_reused": len(parent_bundle["calls"]),
        "new_provider_calls": 0,
        "score_rows": len(rows),
        "canonical_policy": canonical_evidence.POLICY_VERSION,
        "ordinal_median_resolutions": sum(
            criterion["resolution"] == "ordinal_median" for criterion in criteria
        ),
        "evidence_kind_audit_flags": sum(
            "evidence_kind_disagreement" in criterion["audit_flags"]
            for criterion in criteria
        ),
        "citation_audit_flags": sum(
            "citation_disagreement" in criterion["audit_flags"] for criterion in criteria
        ),
        "anchor_repeatability": anchor_metrics,
        "same_judge_repeat_spread": {
            "series": len(spreads),
            "exact_fraction": round(sum(spread == 0 for spread in spreads) / len(spreads), 4),
            "median": statistics.median(spreads),
            "p90": acceptance.percentile(spreads, .9),
            "maximum": max(spreads),
        },
        "company_panel_diversity": diversity,
        "overall_score_distribution": acceptance.score_distribution(
            [row["score"] for row in rows if row["score"] is not None]
        ),
        "negative_control_nonvisual_distribution": acceptance.score_distribution(
            control_nonvisual
        ),
        "limitations": [
            "This validates opinion separation and operational stability, not a single correct human score.",
            "Evidence-kind and citation disagreements remain explicit audit flags.",
            "Production integration, failure behavior, latency, cost, and device acceptance remain separate repository gates.",
        ],
    }
    folder = ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True)
    core.save(folder / "plan.json", {
        "parent": summary["parent"],
        "parent_bundle_sha256": summary["parent_bundle_sha256"],
        "canonical_policy": canonical_evidence.POLICY_VERSION,
        "canonicalizer_sha256": core.digest(Path(canonical_evidence.__file__).read_bytes()),
        "runner_sha256": core.digest(Path(__file__).read_bytes()),
        "provider_calls": 0,
    })
    core.save(folder / "bundle.json", {"evidence": evidence, "rows": rows})
    core.save(folder / "summary.json", summary)
    core.save(ROOT / "latest.json", {"run": str(folder.relative_to(core.ROOT))})
    print(json.dumps({key: value for key, value in summary.items()
                      if key != "company_panel_diversity"}, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
