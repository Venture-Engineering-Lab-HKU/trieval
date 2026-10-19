"""Stress-test the transparent score mapping across the full evidence scale.

This test is deterministic and provider-free. It is not a grounding test: each
control sets every shared criterion to the same ordered 0-4 anchor so scale
reachability and monotonicity can be tested independently of source reading.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import compare_algorithms as core
import full_rubric_benchmark as full
import run_full_product_acceptance as acceptance
import run_multifacet_score_experiment as multifacet


ROOT = full.OUTPUT / "multifacet-calibration-portfolio"
CASES = [
    ("broken", 0),
    ("weak", 1),
    ("mixed", 2),
    ("strong", 3),
    ("exceptional", 4),
]


def build_portfolio_rows(template, profiles, calibration):
    rows = []
    for case_index, (case_id, level) in enumerate(CASES):
        for judge_id, profile in profiles.items():
            for group in template["groups"]:
                criteria = [
                    {"criterion_id": item["id"], "level": level}
                    for item in group["criteria"]
                ]
                priorities = multifacet.fixed_priorities(
                    judge_id, group["id"], calibration
                )
                evidence_position, shared_position = multifacet.profile_evidence_position(
                    criteria, group, priorities["decisive"],
                    priorities["secondary"], calibration,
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
                    evidence_position, severity, attainment, calibration, ceiling
                )
                rows.append({
                    "case": case_id,
                    "case_index": case_index,
                    "uniform_criterion_level": level,
                    "judge": judge_id,
                    "group": group["id"],
                    "score": derived["score"],
                    "score_components": {
                        "shared_evidence_position": shared_position,
                        "decisive_criterion_id": priorities["decisive"],
                        "secondary_criterion_id": priorities["secondary"],
                        "profile_weighted_evidence_position": evidence_position,
                        "rater_severity": round(severity, 3),
                        "priority_attainment": attainment,
                        "priority_attainment_adjustment": derived[
                            "priority_attainment_adjustment"
                        ],
                        "pre_round_total": derived["raw"],
                        "evidence_ceiling": ceiling,
                    },
                })
    return rows


def summarize(rows, contract):
    target = contract["automated_gates"]["calibration_portfolio"]
    case_distributions = {
        case_id: acceptance.score_distribution([
            row["score"] for row in rows if row["case"] == case_id
        ])
        for case_id, _ in CASES
    }
    overall = acceptance.score_distribution([row["score"] for row in rows])
    sequences = []
    for judge_id, group_id in sorted({(row["judge"], row["group"]) for row in rows}):
        scores = [
            next(row["score"] for row in rows
                 if row["judge"] == judge_id and row["group"] == group_id
                 and row["case"] == case_id)
            for case_id, _ in CASES
        ]
        monotonic = all(left <= right for left, right in zip(scores, scores[1:]))
        sequences.append({
            "judge": judge_id,
            "group": group_id,
            "scores": scores,
            "monotonic": monotonic,
        })
    monotonic_fraction = sum(item["monotonic"] for item in sequences) / len(sequences)
    gates = {
        "minimum_cases": len(CASES) >= target["minimum_cases"],
        "full_integer_scale_reachable": (
            overall["distinct_scores"] >= target["minimum_distinct_integer_scores"]
        ),
        "low_tail_reachable": min(row["score"] for row in rows)
                              <= target["required_low_tail_maximum"],
        "high_tail_reachable": max(row["score"] for row in rows)
                               >= target["required_high_tail_minimum"],
        "portfolio_avoids_adjacent_pair_collapse": (
            overall["maximum_adjacent_pair_fraction"]
            <= target["maximum_two_adjacent_score_fraction"]
        ),
        "monotonic_evidence_response": (
            monotonic_fraction >= target["minimum_monotonic_judge_category_fraction"]
        ),
    }
    return {
        "passed": all(gates.values()),
        "gates": gates,
        "case_order": [case_id for case_id, _ in CASES],
        "case_distributions": case_distributions,
        "overall_score_distribution": overall,
        "monotonic_judge_category_fraction": round(monotonic_fraction, 3),
        "monotonic_sequences": sequences,
        "limits": [
            "This is an anchor-scale stress test, not a source-grounding test.",
            "Uniform controls intentionally isolate score behavior from mixed real-deck evidence.",
            "Passing does not replace real-source or qualified-human calibration.",
        ],
    }


def main():
    template = core.read_json(full.TEMPLATE_PATH)
    profiles = core.read_json(full.judge_report.PROFILE_PATH)["judges"]
    calibration = core.read_json(multifacet.CALIBRATION_PATH)
    contract = core.read_json(acceptance.CONTRACT_PATH)
    rows = build_portfolio_rows(template, profiles, calibration)
    summary = summarize(rows, contract)
    folder = ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True, exist_ok=True)
    plan = {
        "cases": [{"id": case_id, "uniform_criterion_level": level}
                  for case_id, level in CASES],
        "judges": list(profiles),
        "categories": [group["id"] for group in template["groups"]],
        "expected_rows": len(CASES) * len(profiles) * len(template["groups"]),
        "provider_calls": 0,
        "calibration_version": calibration["version"],
        "calibration_sha256": core.digest(multifacet.CALIBRATION_PATH.read_bytes()),
        "contract_version": contract["version"],
        "contract_sha256": core.digest(acceptance.CONTRACT_PATH.read_bytes()),
    }
    core.save(folder / "plan.json", plan)
    core.save(folder / "bundle.json", {"rows": rows, "complete": True})
    core.save(folder / "summary.json", summary)
    core.save(ROOT / "latest.json", {"run": str(folder.relative_to(core.ROOT))})
    print(json.dumps(summary, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
