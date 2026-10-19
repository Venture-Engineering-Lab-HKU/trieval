"""Run scoring v2 end to end on three public PDF pitch decks.

Each PDF is independently read, fact-checked, and evidence-adjudicated twice.
Judge/category scores are then calculated from the accepted multi-facet formula.
An explanation is requested once for each distinct evidence state and reused only
when the normalized evidence state is identical. Finally, every category is
audited for source grounding and profile consistency. This remains research-only.
"""
from __future__ import annotations

import argparse
import copy
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from pydantic import Field, create_model

import compare_algorithms as core
import full_rubric_benchmark as full
import run_full_product_acceptance as acceptance
import run_multifacet_score_experiment as multifacet


ROOT = full.OUTPUT / "real-pdf-multifacet-validation"
DEFAULT_CASES = ["bestiebite", "frontfundr", "cloudquill"]
REPEATS = 2


class ResumeHarness(core.Harness):
    """Reuse complete calls from an interrupted run and retry only failed calls."""

    def __init__(self, protocol, sources, folder, live=False, prior=None):
        super().__init__(protocol, sources, folder, live=live)
        self.prior = prior or {}
        self.used_prior = set()
        self.counter = max((item.get("number", 0) for item in self.prior.values()), default=0)

    def ask(self, task, case, schema, instructions, extra=None):
        source = self.sources[case]
        signature = {
            "task": task,
            "case": case,
            "model": core.MODEL,
            "prompt_sha256": core.digest(instructions),
            "extra_sha256": core.digest(extra),
            "evidence_sha256": core.digest(source["units"]),
            "schema_sha256": core.digest(schema.model_json_schema()),
        }
        record = self.prior.get(task)
        if record and record.get("status") == "complete":
            if not all(record.get(key) == value for key, value in signature.items()):
                raise AssertionError(f"Resume request changed: {task}")
            with self.lock:
                self.used_prior.add(task)
                self.calls.append(copy.deepcopy(record))
            print(f"reuse {task}: complete", flush=True)
            return copy.deepcopy(record["result"])
        return super().ask(task, case, schema, instructions, extra)


def assess_shared_evidence(harness, case, repeat, template):
    facts = full.read_facts(harness, case, template, repeat)
    if not facts["valid"]:
        return facts, {
            group["id"]: {"draft": None, "answer": None, "errors": ["source fact review failed"]}
            for group in template["groups"]
        }

    source = harness.sources[case]

    def assess_group(group):
        decision = create_model(
            "ScopedSharedDecision",
            __base__=full.Decision,
            criterion_id=(Literal[tuple(item["id"] for item in group["criteria"])], ...),
            evidence_ids=(list[Literal[tuple(unit["id"] for unit in source["units"])]], ...),
        )
        schema = create_model(
            "ScopedEvidenceAssessment", __base__=full.EvidenceAssessment,
            criteria=(list[decision], ...),
        )
        context = {
            "category": group,
            "facts": [fact for fact in facts["facts"] if fact["status"] == "supported"],
        }
        draft = harness.ask(
            f"{case}/r{repeat}/evidence-draft/{group['id']}", case, schema,
            full.EVIDENCE_RULES, json.dumps(context),
        )
        review_context = {**context, "draft_assessment": (draft or {}).get("criteria", [])}
        answer = harness.ask(
            f"{case}/r{repeat}/evidence-final/{group['id']}", case, schema,
            full.EVIDENCE_REVIEW_RULES, json.dumps(review_context),
        ) if draft else None
        combined = {
            "category_verdict": None,
            "policy_result": None,
            "category_score": None,
            "decisive_policy_test": "Evidence layer only",
            "score_rationale": "Evidence layer only",
            "score_evidence_ids": [],
            "criteria": (answer or {}).get("criteria", []),
            "perspective": "Shared evidence",
            "lens_effect": "No profile applied",
            "confidence": "low",
            "main_concern": "Not scored",
            "next_test": "Not scored",
        }
        ignored = {
            "category score/source completeness conflict",
            "category verdict/source completeness conflict",
            "policy result/source completeness conflict",
            "invalid category score citation",
        }
        errors = [error for error in full.structural_errors(combined, group, source)
                  if error not in ignored]
        return group["id"], {"draft": draft, "answer": answer, "errors": errors}

    with ThreadPoolExecutor(max_workers=core.CONCURRENCY) as executor:
        evidence = dict(executor.map(assess_group, template["groups"]))
    return facts, evidence


def normalized_evidence(criteria):
    return [{
        "criterion_id": item["criterion_id"],
        "status": item["status"],
        "level": item["level"],
        "evidence_kind": item["evidence_kind"],
        "evidence_ids": sorted(item["evidence_ids"]),
    } for item in sorted(criteria, key=lambda item: item["criterion_id"])]


def explanation_schema(source):
    return create_model(
        "ScopedProfileExplanation",
        __base__=multifacet.ProfileExplanation,
        decisive_evidence_ids=(
            list[Literal[tuple(unit["id"] for unit in source["units"])]],
            Field(min_length=1, max_length=4),
        ),
    )


def calculate_row(case, repeat, judge_id, group, shared_criteria, explanation,
                  protocol, scoring, calibration):
    profile = full.judge_report.judge_context(
        judge_id, protocol["judges"][judge_id], scoring, category_id=group["id"]
    )
    priorities = multifacet.fixed_priorities(judge_id, group["id"], calibration)
    errors = []
    if not shared_criteria:
        return {
            "case": case, "repeat": repeat, "judge": judge_id, "group": group["id"],
            "explanation": explanation, "answer": None,
            "errors": ["missing shared evidence assessment"], "score": None,
            "score_audit": "failed", "audit_passed": False, "criterion_audit": {},
        }
    if explanation is None:
        errors.append("missing profile explanation")
    try:
        evidence_position, shared_position = multifacet.profile_evidence_position(
            shared_criteria, group, priorities["decisive"], priorities["secondary"], calibration
        )
        attainment = multifacet.priority_attainment(
            shared_criteria, priorities["decisive"], priorities["secondary"]
        )
    except (KeyError, ValueError) as error:
        errors.append(str(error))
        return {
            "case": case, "repeat": repeat, "judge": judge_id, "group": group["id"],
            "explanation": explanation, "answer": None, "errors": errors, "score": None,
        }
    severity = multifacet.rater_severity(profile, calibration)
    ceiling = multifacet.evidence_ceiling(
        shared_criteria, priorities["decisive"], priorities["secondary"], attainment
    )
    derived = multifacet.derive_score(
        evidence_position, severity, attainment, calibration, ceiling=ceiling
    )
    answer = None
    score = None
    if not errors:
        answer = multifacet.build_answer(
            explanation, priorities, attainment, copy.deepcopy(shared_criteria), profile, group,
            evidence_position, shared_position, severity, ceiling, derived,
        )
        if answer["category_score"] != derived["score"]:
            errors.append("non-deterministic score")
        score = answer["category_score"] if not errors else None
    return {
        "case": case,
        "repeat": repeat,
        "judge": judge_id,
        "group": group["id"],
        "explanation": explanation,
        "answer": answer,
        "errors": errors,
        "score": score,
        "score_audit": "pending",
        "audit_passed": False,
        "criterion_audit": {},
    }


def combined_metrics(rows, template, judges, cases):
    per_case = {
        case: acceptance.acceptance_metrics(
            [row for row in rows if row["case"] == case], template, judges, repeats=REPEATS
        ) for case in cases
    }
    score_spreads = [
        item["spread"] for metrics in per_case.values()
        for item in metrics["score_repeat_series"] if item["spread"] is not None
    ]
    criterion_series = [
        item for metrics in per_case.values() for item in metrics["criterion_level_series"]
    ]
    return {
        "per_case": per_case,
        "maximum_score_repeat_spread": max(score_spreads, default=None),
        "p90_score_repeat_spread": acceptance.percentile(score_spreads, .9),
        "median_score_repeat_spread": (
            sorted(score_spreads)[len(score_spreads) // 2] if score_spreads else None
        ),
        "exact_criterion_level_repeat_fraction": (
            sum(item["exact"] for item in criterion_series) / len(criterion_series)
            if criterion_series else 0
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true")
    mode.add_argument("--resume", type=Path)
    mode.add_argument("--replay", type=Path)
    parser.add_argument("--cases", nargs="+", default=DEFAULT_CASES)
    args = parser.parse_args()

    protocol = core.read_json(core.BASELINE / "protocol.json")
    template = core.read_json(full.TEMPLATE_PATH)
    scoring = full.judge_report.load_scoring_config()
    calibration = core.read_json(multifacet.CALIBRATION_PATH)
    contract = core.read_json(acceptance.CONTRACT_PATH)
    judges = list(protocol["judges"])
    sources = full.sources_for(args.cases, protocol)
    for case, source in sources.items():
        if source["provenance"] not in {"public_pdf", "Publicly hosted pitch PDF; not human-scored"}:
            raise ValueError(f"Real-source validation requires public PDFs: {case}")

    folder = args.resume or args.replay or ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True, exist_ok=True)
    plan = {
        "model": core.MODEL,
        "cases": args.cases,
        "judges": judges,
        "categories": [group["id"] for group in template["groups"]],
        "repeats": REPEATS,
        "source_runs": len(args.cases) * REPEATS,
        "source_pages": {case: len(source["units"]) for case, source in sources.items()},
        "sources": {case: {key: value for key, value in source.items() if key != "units"}
                    for case, source in sources.items()},
        "template_sha256": core.digest(full.TEMPLATE_PATH.read_bytes()),
        "profile_sha256": core.digest(full.judge_report.PROFILE_PATH.read_bytes()),
        "calibration_sha256": core.digest(multifacet.CALIBRATION_PATH.read_bytes()),
        "contract_sha256": core.digest(acceptance.CONTRACT_PATH.read_bytes()),
        "runner_sha256": core.digest(Path(__file__).read_bytes()),
        "method": "independent source read + fact verification + shared evidence adjudication + deterministic multi-facet judge score + profile explanation + category grounding/profile audit",
        "privacy": "All selected PDFs are public repository fixtures approved for provider transmission.",
        "human_reference_labels": False,
        "scope": "Research real-source gate only; no production graph, checkpoint, migration, or private source changes.",
    }
    prior_calls = {}
    if args.resume or args.replay:
        if plan != core.read_json(folder / "plan.json"):
            raise AssertionError("Frozen real-source plan changed")
        bundle_path = folder / "bundle.json"
        partial_path = folder / "partial.json"
        saved = core.read_json(bundle_path if bundle_path.exists() else partial_path)
        prior_calls = {call["task"]: call for call in saved["calls"]}
    else:
        core.save(folder / "plan.json", plan)

    if not (args.live or args.resume or args.replay):
        print(json.dumps(plan, indent=2))
        print("Real PDF validation prepared; no provider calls.")
        return

    core.MAX_CALLS = 500
    core.PROJECT = "trieval-real-pdf-multifacet-validation"
    harness = (core.Harness(protocol, sources, folder, live=False, replay=prior_calls)
               if args.replay else ResumeHarness(
                   protocol, sources, folder, live=True, prior=prior_calls
               ))

    facts = {}
    evidence = {}
    for case in args.cases:
        for repeat in range(REPEATS):
            source_facts, source_evidence = assess_shared_evidence(
                harness, case, repeat, template
            )
            facts[f"{case}/r{repeat}"] = source_facts
            evidence[f"{case}/r{repeat}"] = source_evidence
            if not args.replay:
                core.save(folder / "partial.json", {
                    "facts": facts, "evidence": evidence, "rows": [], "audits": [],
                    "calls": harness.calls,
                })

    explanation_jobs = {}
    row_specs = []
    for case in args.cases:
        source = sources[case]
        supported_facts = {
            repeat: [fact for fact in facts[f"{case}/r{repeat}"]["facts"]
                     if fact["status"] == "supported"]
            for repeat in range(REPEATS)
        }
        for repeat in range(REPEATS):
            for group in template["groups"]:
                evidence_item = evidence[f"{case}/r{repeat}"][group["id"]]
                criteria = (evidence_item["answer"] or {}).get("criteria", [])
                fingerprint = core.digest(normalized_evidence(criteria))[:16] if criteria else "missing"
                for judge_id in judges:
                    key = (case, judge_id, group["id"], fingerprint)
                    row_specs.append((case, repeat, judge_id, group, criteria, key))
                    if criteria and key not in explanation_jobs:
                        profile = full.judge_report.judge_context(
                            judge_id, protocol["judges"][judge_id], scoring,
                            category_id=group["id"],
                        )
                        priorities = multifacet.fixed_priorities(
                            judge_id, group["id"], calibration
                        )
                        explanation_jobs[key] = {
                            "case": case,
                            "schema": explanation_schema(source),
                            "task": f"{case}/multifacet-{fingerprint}/{judge_id}/{group['id']}",
                            "context": {
                                "category": group,
                                "judge_profile": profile,
                                "fixed_profile_priorities": priorities,
                                "shared_criteria": criteria,
                                "facts": supported_facts[repeat],
                            },
                        }

    def explain(item):
        key, job = item
        result = harness.ask(
            job["task"], job["case"], job["schema"], multifacet.EXPLANATION_RULES,
            json.dumps(job["context"]),
        )
        return key, result

    with ThreadPoolExecutor(max_workers=core.CONCURRENCY) as executor:
        explanations = dict(executor.map(explain, explanation_jobs.items()))

    rows = [calculate_row(
        case, repeat, judge_id, group, criteria, explanations.get(key),
        protocol, scoring, calibration,
    ) for case, repeat, judge_id, group, criteria, key in row_specs]
    if not args.replay:
        core.save(folder / "partial.json", {
            "facts": facts, "evidence": evidence, "rows": rows, "audits": [],
            "calls": harness.calls,
        })

    audits = []
    for case in args.cases:
        for repeat in range(REPEATS):
            panel = [row for row in rows if row["case"] == case and row["repeat"] == repeat]
            with ThreadPoolExecutor(max_workers=core.CONCURRENCY) as executor:
                jobs = [executor.submit(
                    full.audit_category, harness, case, repeat, group, panel,
                    protocol["judges"], scoring,
                ) for group in template["groups"]]
                audits.extend(job.result() for job in jobs)
            if not args.replay:
                core.save(folder / "partial.json", {
                    "facts": facts, "evidence": evidence, "rows": rows, "audits": audits,
                    "calls": harness.calls,
                })

    audit_summary = full.summarize(rows, audits, harness.calls, judges, REPEATS)
    metrics = combined_metrics(rows, template, judges, args.cases)
    gate = contract["real_source_gates"]
    audit_rate = (sum(row["audit_passed"] for row in rows) / len(rows)) if rows else 0
    gates = {
        "minimum_pitch_decks": len(args.cases) >= gate["minimum_pitch_decks"],
        "minimum_repeats": REPEATS >= gate["minimum_repeats"],
        "public_source_privacy": all(
            source["provenance"] in {"public_pdf", "Publicly hosted pitch PDF; not human-scored"}
            for source in sources.values()
        ),
        "provider_success": audit_summary["provider_failures"] == gate["required_provider_failures"],
        "source_fact_success": all(item["valid"] for item in facts.values()),
        "all_evidence_adjudicated": all(
            not item["errors"] and item["answer"] is not None
            for run in evidence.values() for item in run.values()
        ),
        "all_rows_scored": len(rows) == len(args.cases) * REPEATS * len(judges) * len(template["groups"])
                           and all(row["score"] is not None for row in rows),
        "grounding_and_profile_audit_rate": audit_rate >= gate["required_grounding_and_profile_audit_rate"],
        "p90_within_profile_category_spread": metrics["p90_score_repeat_spread"] is not None
            and metrics["p90_score_repeat_spread"] <= gate["maximum_p90_within_profile_category_spread"],
    }
    summary = {
        "status": "passed_real_source_automated_gate" if all(gates.values()) else "failed_real_source_automated_gate",
        "passed": all(gates.values()),
        "gates": gates,
        "cases": args.cases,
        "source_pages": plan["source_pages"],
        "source_runs": len(facts),
        "provider_calls": len(harness.calls),
        "new_provider_calls": len([call for call in harness.calls if call["task"] not in prior_calls]),
        "provider_failures": audit_summary["provider_failures"],
        "estimated_usd": round(sum(call.get("estimated_usd", 0) for call in harness.calls), 6),
        "criterion_decisions": sum(
            len((item["answer"] or {}).get("criteria", []))
            for run in evidence.values() for item in run.values()
        ),
        "score_rows": len(rows),
        "audited_score_rows": sum(row["audit_passed"] for row in rows),
        "grounding_and_profile_audit_rate": round(audit_rate, 4),
        "audit_flags": audit_summary["audit_flags"],
        "maximum_score_repeat_spread": metrics["maximum_score_repeat_spread"],
        "p90_score_repeat_spread": metrics["p90_score_repeat_spread"],
        "median_score_repeat_spread": metrics["median_score_repeat_spread"],
        "exact_criterion_level_repeat_fraction": round(
            metrics["exact_criterion_level_repeat_fraction"], 4
        ),
        "per_case": {
            case: {
                "overall_score_distribution": item["overall_score_distribution"],
                "category_diversity": item["category_diversity"],
                "maximum_score_repeat_spread": item["maximum_score_repeat_spread"],
                "p90_score_repeat_spread": item["p90_score_repeat_spread"],
                "median_score_repeat_spread": item["median_score_repeat_spread"],
                "exact_criterion_level_repeat_fraction": round(
                    item["exact_criterion_level_repeat_fraction"], 4
                ),
            } for case, item in metrics["per_case"].items()
        },
        "limitations": [
            "The PDFs are public fixtures but have no qualified-human reference scores.",
            "Grounding/profile audits use the same model family and are not independent human validation.",
            "A score distribution is descriptive; real decks are not required to use every integer.",
            "Passing this gate does not satisfy the separate human or production gates.",
        ],
    }

    if args.replay:
        if harness.used != set(prior_calls):
            raise AssertionError("Replay did not use every frozen call")
        if summary != core.read_json(folder / "summary.json"):
            raise AssertionError("Replay summary changed")
        print("Real PDF validation replayed exactly; no provider calls.")
        return

    core.save(folder / "bundle.json", {
        "facts": facts,
        "evidence": evidence,
        "rows": rows,
        "audits": audits,
        "calls": harness.calls,
        "complete": True,
    })
    core.save(folder / "metrics.json", metrics)
    core.save(folder / "summary.json", summary)
    full.verify_traces(harness, folder)
    core.save(ROOT / "latest.json", {"run": str(folder.relative_to(core.ROOT))})
    print(json.dumps({key: value for key, value in summary.items()
                      if key not in {"audit_flags", "per_case"}}, indent=2))
    print("Saved", folder, flush=True)


if __name__ == "__main__":
    main()
