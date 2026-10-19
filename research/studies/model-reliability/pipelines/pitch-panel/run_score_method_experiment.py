"""Isolate the judge-scoring method on frozen, previously adjudicated evidence.

The pilot reuses one complete synthetic source plus its shared evidence assessment
from a frozen parent run. It makes no new source-reading or evidence-anchor calls.
Each judge receives the same evidence, its own versioned category decision contract, and
returns an ordinal verdict followed by a whole-number score. Model audits and
preregistered diversity metrics decide whether the method merits a full rerun.
"""
from __future__ import annotations

import argparse
import copy
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from pydantic import create_model

import compare_algorithms as core
import full_rubric_benchmark as full
import run_full_product_acceptance as acceptance


ROOT = full.OUTPUT / "score-method-experiment"


def diversity_gates(metrics, contract):
    target = contract["automated_gates"]["full_agent_synthetic"]
    rows = metrics["category_diversity"]
    gates = {
        "all_categories_have_practical_separation": bool(rows and all(
            row["judge_mean_range"] is not None
            and row["judge_mean_range"] >= target["minimum_category_judge_mean_range"]
            and row["average_pairwise_judge_mean_gap"] >= target["minimum_average_pairwise_judge_mean_gap"]
            for row in rows)),
        "all_category_repeats_use_broad_scale": bool(rows and all(
            row["minimum_repeat_distinct_scores"] is not None
            and row["minimum_repeat_distinct_scores"] >= target["minimum_distinct_integer_scores_per_repeat"]
            and row["minimum_repeat_effective_score_count"] is not None
            and row["minimum_repeat_effective_score_count"] >= target["minimum_effective_integer_scores_per_repeat"]
            and row["minimum_repeat_unequal_pair_fraction"] is not None
            and row["minimum_repeat_unequal_pair_fraction"] >= target["minimum_unequal_judge_pair_fraction_per_repeat"]
            for row in rows)),
        "all_category_repeats_avoid_single_score_dominance": bool(rows and all(
            row["maximum_repeat_dominant_fraction"] is not None
            and row["maximum_repeat_dominant_fraction"] <= target["maximum_dominant_integer_fraction_per_repeat"]
            for row in rows)),
        "all_category_repeats_avoid_adjacent_pair_collapse": bool(rows and all(
            row["maximum_repeat_adjacent_pair_fraction"] is not None
            and row["maximum_repeat_adjacent_pair_fraction"] <= target["maximum_adjacent_integer_pair_fraction_per_repeat"]
            for row in rows)),
        "profile_signal_exceeds_repeat_noise": bool(rows and all(
            row["between_exceeds_within"] for row in rows)),
    }
    return gates


def stability_gates(metrics, contract, repeats):
    """Apply preregistered stability limits only to the three-repeat confirmation."""
    target = contract["automated_gates"]["full_agent_synthetic"]
    if repeats < target["repeats"]:
        return {}
    return {
        "maximum_repeat_spread": metrics["maximum_score_repeat_spread"] is not None
                                 and metrics["maximum_score_repeat_spread"]
                                 <= target["maximum_within_profile_category_spread"],
        "p90_repeat_spread": metrics["p90_score_repeat_spread"] is not None
                             and metrics["p90_score_repeat_spread"]
                             <= target["maximum_p90_within_profile_category_spread"],
        "median_repeat_spread": metrics["median_score_repeat_spread"] is not None
                                and metrics["median_score_repeat_spread"]
                                <= target["maximum_median_within_profile_category_spread"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true")
    mode.add_argument("--replay", type=Path)
    parser.add_argument("--parent", type=Path)
    parser.add_argument("--repeats", type=int, choices=[1, 2, 3], default=1)
    parser.add_argument("--categories", nargs="+", choices=sorted(full.judge_report.CATEGORY_IDS))
    args = parser.parse_args()

    if args.replay:
        frozen = core.read_json(args.replay / "plan.json")
        args.repeats = frozen["repeats"]
        args.categories = frozen["categories"]
        parent = core.ROOT / frozen["parent"]
    else:
        latest = core.read_json(full.OUTPUT / "final-product-acceptance" / "latest.json")
        parent = args.parent or core.ROOT / latest["run"]
    parent_plan = core.read_json(parent / "plan.json")
    parent_bundle = core.read_json(parent / "bundle.json")
    protocol = core.read_json(core.BASELINE / "protocol.json")
    template = core.read_json(full.TEMPLATE_PATH)
    scoring = full.judge_report.load_scoring_config()
    contract = core.read_json(acceptance.CONTRACT_PATH)
    judges = list(protocol["judges"])
    selected_ids = args.categories or [group["id"] for group in template["groups"]]
    selected_groups = [group for group in template["groups"] if group["id"] in selected_ids]
    selected_template = {**template, "groups": selected_groups}
    case = parent_plan["case"]
    source_path = core.ROOT / parent_plan["source_path"]
    source = full.pdf_source(source_path, "frozen_parent_synthetic_control")
    if source["sha256"] != parent_plan["source_pdf_sha256"]:
        raise ValueError("Frozen parent source changed")
    plan = {
        "model": core.MODEL,
        "case": case,
        "judges": judges,
        "categories": selected_ids,
        "repeats": args.repeats,
        "expected_calls": args.repeats * (len(judges) * len(selected_groups) + len(selected_groups)),
        "parent": str(parent.relative_to(core.ROOT)),
        "parent_bundle_sha256": core.digest((parent / "bundle.json").read_bytes()),
        "source_pdf_sha256": source["sha256"],
        "engine_sha256": core.digest(Path(full.__file__).read_bytes()),
        "experiment_sha256": core.digest(Path(__file__).read_bytes()),
        "profile_version": scoring["version"],
        "profile_sha256": core.digest(full.judge_report.PROFILE_PATH.read_bytes()),
        "contract_version": contract["version"],
        "contract_sha256": core.digest(acceptance.CONTRACT_PATH.read_bytes()),
        "method": "category decision contract -> ordinal verdict -> whole-number score",
        "scope": "Scoring-method isolation on frozen shared evidence; source reading and evidence-anchor correctness are inherited from the identified parent run."
    }
    if not args.live and not args.replay:
        print(json.dumps(plan, indent=2))
        print("Score-method experiment prepared; no provider calls.")
        return

    folder = args.replay or ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True, exist_ok=True)
    saved = None
    if args.replay:
        if plan != core.read_json(folder / "plan.json"):
            raise AssertionError("Frozen score-method experiment changed")
        saved = {call["task"]: call for call in core.read_json(folder / "bundle.json")["calls"]}
    else:
        core.save(folder / "plan.json", plan)

    core.MAX_CALLS = 180
    core.PROJECT = "trieval-score-method-experiment"
    harness = core.Harness(protocol, {case: source}, folder, args.live, saved)
    rows = []
    audits = []
    parent_repeats = parent_plan["repeats"]

    def judge_one(repeat, judge_id, group):
        parent_repeat = repeat % parent_repeats
        parent_row = next(row for row in parent_bundle["rows"]
                          if row["repeat"] == parent_repeat and row["group"] == group["id"])
        shared_criteria = copy.deepcopy(parent_row["answer"]["criteria"])
        facts = [fact for fact in parent_bundle["facts"][f"{case}/r{parent_repeat}"]["facts"]
                 if fact["status"] == "supported"]
        schema = create_model(
            "ScopedContractJudgeScore", __base__=full.JudgeScore,
            score_evidence_ids=(list[Literal[tuple(unit["id"] for unit in source["units"])]], ...),
        )
        profile = full.judge_report.judge_context(
            judge_id, protocol["judges"][judge_id], scoring, category_id=group["id"])
        instructions = full.JUDGE_RULES + "\nYOUR JUDGE PROFILE: " + json.dumps(profile)
        context = {"category": group, "judge_profile": profile,
                   "category_decision_contract": profile["category_decision_contract"],
                   "shared_criteria": shared_criteria, "facts": facts}
        answer = harness.ask(f"{case}/method-r{repeat}/{judge_id}/{group['id']}", case, schema,
                             instructions, json.dumps(context))
        combined = {**answer, "criteria": shared_criteria} if answer is not None else None
        errors = full.structural_errors(combined, group, source)
        return {"case": case, "repeat": repeat, "judge": judge_id, "group": group["id"],
                "answer": combined, "errors": errors,
                "score": combined["category_score"] if combined is not None and not errors else None}

    for repeat in range(args.repeats):
        with ThreadPoolExecutor(max_workers=core.CONCURRENCY) as executor:
            jobs = [executor.submit(judge_one, repeat, judge_id, group)
                    for judge_id in judges for group in selected_groups]
            panel = [job.result() for job in jobs]
        rows.extend(panel)
        with ThreadPoolExecutor(max_workers=core.CONCURRENCY) as executor:
            jobs = [executor.submit(full.audit_category, harness, case, repeat, group, panel,
                                    protocol["judges"], scoring) for group in selected_groups]
            audits.extend(job.result() for job in jobs)
        if not args.replay:
            core.save(folder / "partial.json", {"rows": rows, "audits": audits, "calls": harness.calls})

    summary = full.summarize(rows, audits, harness.calls, judges, args.repeats)
    metrics = acceptance.acceptance_metrics(rows, selected_template, judges, repeats=args.repeats)
    reports = full.build_reports(rows, selected_template, protocol, scoring, {case: source}, judges,
                                 [case], args.repeats)
    report_errors = [full.judge_report.report_errors(report, selected_template, judges)
                     for report in reports]
    gates = diversity_gates(metrics, contract)
    gates.update(stability_gates(metrics, contract, args.repeats))
    gates.update({
        "provider_success": summary["provider_failures"] == 0,
        "all_rows_scored": summary["category_rows"] == args.repeats * len(judges) * len(selected_groups)
                           and summary["scored_categories"] == summary["category_rows"],
        "all_model_audits_pass": summary["categories_passing_model_audit"] == summary["category_rows"]
                                 and not summary["audit_flags"] and summary["audit_failures"] == 0,
        "reports_valid": len(reports) == args.repeats and not any(report_errors),
    })
    result = {"gates": gates, "passed": all(gates.values()),
              "validation_scope": ("three-repeat confirmation" if args.repeats == 3
                                   else "one-repeat separation pilot"),
              "stability_tested": args.repeats == 3,
              "category_diversity": metrics["category_diversity"],
              "maximum_repeat_spread": metrics["maximum_score_repeat_spread"],
              "p90_repeat_spread": metrics["p90_score_repeat_spread"],
              "median_repeat_spread": metrics["median_score_repeat_spread"],
              "audit_flags": summary["audit_flags"], "calls": summary["calls"],
              "provider_failures": summary["provider_failures"], "estimated_usd": summary["estimated_usd"],
              "report_errors": report_errors,
              "limits": ["Synthetic source and same-model audits are not human calibration.",
                         "A one-repeat pilot tests separation but not within-judge stability.",
                         "A pass authorizes a full research rerun, not production integration."]}

    if args.replay:
        if harness.used != set(saved):
            raise AssertionError("Replay did not use every frozen call")
        if result != core.read_json(folder / "summary.json"):
            raise AssertionError("Replay summary changed")
        print("Score-method experiment replayed exactly; no provider calls.")
        return

    core.save(folder / "bundle.json", {"rows": rows, "audits": audits,
                                        "calls": harness.calls, "complete": True})
    core.save(folder / "metrics.json", metrics)
    core.save(folder / "summary.json", result)
    full.save_reports(folder, reports)
    full.verify_traces(harness, folder)
    core.save(ROOT / "latest.json", {"run": str(folder.relative_to(core.ROOT))})
    print(json.dumps(result, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
