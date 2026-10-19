"""Apply scoring v2 to the latest compatible saved real-source evidence repeats.

This fallback makes no provider calls. It is not a substitute for the fresh PDF
gate: it inherits an October 13 requirement-level component run. It exists so
the deterministic score layer can still be stress-tested while provider credits
are unavailable.
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import compare_algorithms as core
import full_rubric_benchmark as full
import run_full_product_acceptance as acceptance
import run_multifacet_score_experiment as multifacet


ROOT = full.OUTPUT / "saved-real-evidence-v2-rescore"
DEFAULT_PARENT = full.OUTPUT / "20261013T093653813598Z-requirements"


def shared_criteria(parent_row, group):
    checks = {
        item["requirement_id"]: item for item in parent_row["answer"]["checks"]
    }
    result = []
    for criterion in group["criteria"]:
        level = parent_row["levels"][criterion["id"]]
        requirement = checks[f"{criterion['id']}/L{level if level else 1}"]
        result.append({
            "criterion_id": criterion["id"],
            "status": "assessable",
            "level": level,
            "evidence_kind": "description",
            "evidence_ids": [requirement["evidence_id"]],
            "observation": requirement["observation"],
            "reason": requirement["reason"],
        })
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parent", type=Path, default=DEFAULT_PARENT)
    args = parser.parse_args()
    parent = args.parent.resolve()
    parent_plan = core.read_json(parent / "plan.json")
    parent_bundle = core.read_json(parent / "bundle.json")
    template = core.read_json(parent / "full-rubric.json")
    protocol = core.read_json(core.BASELINE / "protocol.json")
    scoring = full.judge_report.load_scoring_config()
    calibration = core.read_json(multifacet.CALIBRATION_PATH)
    judges = list(protocol["judges"])
    cases = parent_plan["cases"]
    repeats = parent_plan["repeats"]
    rows = []

    for case in cases:
        for repeat in range(repeats):
            for group in template["groups"]:
                parent_row = next(
                    row for row in parent_bundle["rows"]
                    if row["case"] == case and row["repeat"] == repeat
                    and row["group"] == group["id"]
                )
                criteria = shared_criteria(parent_row, group)
                for judge_id in judges:
                    profile = full.judge_report.judge_context(
                        judge_id, protocol["judges"][judge_id], scoring,
                        category_id=group["id"],
                    )
                    priorities = multifacet.fixed_priorities(
                        judge_id, group["id"], calibration
                    )
                    evidence_position, shared_position = multifacet.profile_evidence_position(
                        criteria, group, priorities["decisive"], priorities["secondary"],
                        calibration,
                    )
                    attainment = multifacet.priority_attainment(
                        criteria, priorities["decisive"], priorities["secondary"]
                    )
                    severity = multifacet.rater_severity(profile, calibration)
                    ceiling = multifacet.evidence_ceiling(
                        criteria, priorities["decisive"], priorities["secondary"],
                        attainment,
                    )
                    derived = multifacet.derive_score(
                        evidence_position, severity, attainment, calibration,
                        ceiling=ceiling,
                    )
                    rows.append({
                        "case": case,
                        "repeat": repeat,
                        "judge": judge_id,
                        "group": group["id"],
                        "score": derived["score"],
                        "answer": {
                            "criteria": criteria,
                            "score_components": {
                                "shared_evidence_position": round(shared_position, 3),
                                "profile_weighted_evidence_position": round(evidence_position, 3),
                                "rater_severity": round(severity, 3),
                                "priority_attainment": attainment,
                                "priority_attainment_adjustment": derived[
                                    "priority_attainment_adjustment"
                                ],
                                "pre_round_total": derived["raw"],
                                "evidence_ceiling": ceiling,
                                "decisive_criterion_id": priorities["decisive"],
                                "secondary_criterion_id": priorities["secondary"],
                            },
                        },
                    })

    per_case = {
        case: acceptance.acceptance_metrics(
            [row for row in rows if row["case"] == case], template, judges,
            repeats=repeats,
        ) for case in cases
    }
    spreads = [
        item["spread"] for metrics in per_case.values()
        for item in metrics["score_repeat_series"] if item["spread"] is not None
    ]
    criterion_series = [
        item for metrics in per_case.values() for item in metrics["criterion_level_series"]
    ]
    summary = {
        "status": "historical_real_source_evidence_rescored_offline",
        "provider_calls": 0,
        "parent": str(parent.relative_to(core.ROOT)),
        "parent_bundle_sha256": core.digest((parent / "bundle.json").read_bytes()),
        "cases": cases,
        "repeats": repeats,
        "score_rows": len(rows),
        "maximum_score_repeat_spread": max(spreads),
        "p90_score_repeat_spread": acceptance.percentile(spreads, .9),
        "median_score_repeat_spread": sorted(spreads)[len(spreads) // 2],
        "exact_criterion_level_repeat_fraction": round(
            sum(item["exact"] for item in criterion_series) / len(criterion_series), 4
        ),
        "per_case": {
            case: {
                "overall_score_distribution": metrics["overall_score_distribution"],
                "category_diversity": metrics["category_diversity"],
                "maximum_score_repeat_spread": metrics["maximum_score_repeat_spread"],
                "p90_score_repeat_spread": metrics["p90_score_repeat_spread"],
                "median_score_repeat_spread": metrics["median_score_repeat_spread"],
                "exact_criterion_level_repeat_fraction": round(
                    metrics["exact_criterion_level_repeat_fraction"], 4
                ),
            } for case, metrics in per_case.items()
        },
        "limitations": [
            "This is an offline rescore of saved requirement-level evidence, not a fresh source run.",
            "CloudQuill is a PDF; Goodybag is a saved video source.",
            "The parent component run has no qualified-human reference labels.",
            "No explanation or grounding/profile audit was regenerated.",
        ],
    }
    folder = ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True)
    (folder / "plan.json").write_text(json.dumps({
        "parent": str(parent.relative_to(core.ROOT)),
        "parent_plan_sha256": core.digest((parent / "plan.json").read_bytes()),
        "parent_bundle_sha256": core.digest((parent / "bundle.json").read_bytes()),
        "calibration_sha256": core.digest(multifacet.CALIBRATION_PATH.read_bytes()),
        "runner_sha256": core.digest(Path(__file__).read_bytes()),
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
