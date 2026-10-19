"""Run the research candidate's strict ten-PDF evidence and score gate.

The gate uses three independent shared-evidence passes per category and a
deterministic 2-of-3 canonicalizer before any judge score is calculated.  It
does not ask a model to choose a number and it never averages judge opinions.
Dry-run is the default; --live or --resume is required for provider calls.
"""
from __future__ import annotations

import argparse
import copy
import json
import statistics
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

import pymupdf
from pydantic import create_model

import canonical_evidence
import compare_algorithms as core
import full_rubric_benchmark as full
import run_decimal_precision_experiment as precision
import run_full_product_acceptance as acceptance
import run_multifacet_score_experiment as multifacet
from run_real_pdf_multifacet_validation import ResumeHarness


ROOT = full.OUTPUT / "ten-pdf-semantic-gate"
MANIFEST_PATH = Path(__file__).with_name("public-pdf-ten-case-manifest.json")
REPEATS = 2
EVIDENCE_PASSES = 3


def load_manifest() -> dict:
    manifest = core.read_json(MANIFEST_PATH)
    if len(manifest["cases"]) != 10:
        raise ValueError("The frozen semantic gate requires exactly ten PDFs")
    return manifest


def source_inventory(manifest: dict) -> dict:
    inventory = {}
    for case, spec in manifest["cases"].items():
        path = core.ROOT / spec["path"]
        digest = core.digest(path.read_bytes())
        if digest != spec["sha256"]:
            raise ValueError(f"Frozen source hash changed: {case}")
        with pymupdf.open(path) as document:
            if not len(document) or document.needs_pass:
                raise ValueError(f"Empty or locked source: {case}")
            pages = len(document)
        inventory[case] = {**spec, "pages": pages}
    return inventory


def load_sources(inventory: dict) -> dict:
    result = {}
    for case, spec in inventory.items():
        source = full.pdf_source(core.ROOT / spec["path"], "public_pdf")
        if source["sha256"] != spec["sha256"]:
            raise ValueError(f"Rendered source hash changed: {case}")
        result[case] = source
    return result


def assessment_schema(source: dict, group: dict):
    decision = create_model(
        "ScopedCanonicalDecision",
        __base__=full.Decision,
        criterion_id=(Literal[tuple(item["id"] for item in group["criteria"])], ...),
        evidence_ids=(list[Literal[tuple(unit["id"] for unit in source["units"])]], ...),
    )
    return create_model(
        "ScopedCanonicalAssessment",
        __base__=full.EvidenceAssessment,
        criteria=(list[decision], ...),
    )


def assessment_errors(answer: dict | None, group: dict, source: dict) -> list[str]:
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
    return [error for error in full.structural_errors(combined, group, source)
            if error not in ignored]


def assess_category(harness, case: str, repeat: int, group: dict,
                    facts: dict, template_sha256: str) -> dict:
    source = harness.sources[case]
    schema = assessment_schema(source, group)
    context = {
        "category": group,
        "facts": [fact for fact in facts["facts"] if fact["status"] == "supported"],
        "independence_rule": (
            "This is an independent factual-anchor pass. Do not infer or imitate "
            "another pass, a judge personality, or a desired score distribution."
        ),
    }

    def run_pass(pass_number: int):
        answer = harness.ask(
            f"{case}/r{repeat}/canonical-evidence-{pass_number}/{group['id']}",
            case, schema, full.EVIDENCE_RULES, json.dumps(context),
        )
        return answer if not assessment_errors(answer, group, source) else None

    with ThreadPoolExecutor(max_workers=EVIDENCE_PASSES) as executor:
        passes = list(executor.map(run_pass, range(1, EVIDENCE_PASSES + 1)))
    record = canonical_evidence.canonicalize(
        passes,
        [criterion["id"] for criterion in group["criteria"]],
        source["sha256"],
        template_sha256,
    )
    return {"passes": passes, "canonical": record}


def score_row(case: str, repeat: int, judge_id: str, group: dict,
              canonical: dict, protocol: dict, scoring: dict,
              calibration: dict) -> dict:
    base = {"case": case, "repeat": repeat, "judge": judge_id, "group": group["id"]}
    if not canonical["publishable"]:
        return {**base, "score": None, "answer": None,
                "errors": ["canonical evidence requires manual evidence review"]}
    criteria = copy.deepcopy(canonical["canonical_criteria"])
    profile = full.judge_report.judge_context(
        judge_id, protocol["judges"][judge_id], scoring, category_id=group["id"]
    )
    priorities = multifacet.fixed_priorities(judge_id, group["id"], calibration)
    evidence_position, shared_position = multifacet.profile_evidence_position(
        criteria, group, priorities["decisive"], priorities["secondary"], calibration
    )
    attainment = multifacet.priority_attainment(
        criteria, priorities["decisive"], priorities["secondary"]
    )
    severity = multifacet.rater_severity(profile, calibration)
    ceiling = multifacet.evidence_ceiling(
        criteria, priorities["decisive"], priorities["secondary"], attainment
    )
    derived = multifacet.derive_score(
        evidence_position, severity, attainment, calibration, ceiling=ceiling
    )
    display = precision.display_scores(
        derived["raw"], calibration["score_scale"]["minimum"],
        calibration["score_scale"]["maximum"], ceiling,
    )
    if display["category_score"] != derived["score"]:
        raise AssertionError("Authoritative whole-score derivation changed")
    answer = {
        "category_score": display["category_score"],
        "audit_pre_round_score": display["audit_pre_round_score"],
        "audit_precision_note": display["audit_precision_note"],
        "criteria": criteria,
        "score_components": {
            "shared_evidence_position": round(shared_position, 3),
            "decisive_criterion_id": priorities["decisive"],
            "secondary_criterion_id": priorities["secondary"],
            "profile_weighted_evidence_position": round(evidence_position, 3),
            "rater_severity": round(severity, 3),
            "priority_attainment": attainment,
            "priority_attainment_adjustment": derived["priority_attainment_adjustment"],
            "evidence_ceiling": ceiling,
            "pre_round_total": derived["raw"],
        },
    }
    return {**base, "score": display["category_score"], "answer": answer, "errors": []}


def exact_anchor_repeat_fraction(evidence: dict, cases: list[str], groups: list[dict]) -> float:
    matches = []
    for case in cases:
        for group in groups:
            left = evidence.get(f"{case}/r0", {}).get(group["id"], {}).get("canonical")
            right = evidence.get(f"{case}/r1", {}).get(group["id"], {}).get("canonical")
            for criterion in group["criteria"]:
                criterion_id = criterion["id"]
                def anchor(record):
                    item = next(value for value in record["criteria"]
                                if value["criterion_id"] == criterion_id)
                    decision = item["decision"]
                    return ((decision or {}).get("status"), (decision or {}).get("level"))
                matches.append(bool(
                    left and right and left["publishable"] and right["publishable"]
                    and anchor(left) == anchor(right)
                ))
    return sum(matches) / len(matches) if matches else 0.0


def panel_diversity(rows: list[dict], cases: list[str], groups: list[dict]) -> dict:
    panels = []
    for case in cases:
        for repeat in range(REPEATS):
            for group in groups:
                values = [row["score"] for row in rows if row["case"] == case
                          and row["repeat"] == repeat and row["group"] == group["id"]
                          and row["score"] is not None]
                panels.append({
                    "case": case,
                    "repeat": repeat,
                    "group": group["id"],
                    **acceptance.score_distribution(values),
                })
    return {
        "panels": panels,
        "minimum_distinct_scores": min(
            (item["distinct_scores"] for item in panels), default=0
        ),
        "maximum_dominant_fraction": max(
            (item["dominant_fraction"] or 1 for item in panels), default=1
        ),
        "maximum_adjacent_pair_fraction": max(
            (item["maximum_adjacent_pair_fraction"] or 1 for item in panels), default=1
        ),
    }


def repeat_spreads(rows: list[dict], cases: list[str], judges: list[str],
                   groups: list[dict]) -> list[float]:
    result = []
    for case in cases:
        for judge in judges:
            for group in groups:
                values = [row["score"] for row in rows if row["case"] == case
                          and row["judge"] == judge and row["group"] == group["id"]
                          and row["score"] is not None]
                if len(values) == REPEATS:
                    result.append(max(values) - min(values))
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true")
    mode.add_argument("--resume", type=Path)
    args = parser.parse_args()

    manifest = load_manifest()
    inventory = source_inventory(manifest)
    protocol = core.read_json(core.BASELINE / "protocol.json")
    template = core.read_json(full.TEMPLATE_PATH)
    scoring = full.judge_report.load_scoring_config()
    calibration = core.read_json(multifacet.CALIBRATION_PATH)
    contract = core.read_json(acceptance.CONTRACT_PATH)
    cases = list(inventory)
    judges = list(protocol["judges"])
    template_sha256 = core.digest(full.TEMPLATE_PATH.read_bytes())
    expected_calls = len(cases) * REPEATS * (
        3 + EVIDENCE_PASSES * len(template["groups"])
    )
    plan = {
        "model": core.MODEL,
        "cases": cases,
        "roles": {case: spec["role"] for case, spec in inventory.items()},
        "pages": {case: spec["pages"] for case, spec in inventory.items()},
        "total_pages": sum(spec["pages"] for spec in inventory.values()),
        "repeats": REPEATS,
        "evidence_passes_per_category": EVIDENCE_PASSES,
        "expected_provider_calls": expected_calls,
        "expected_score_rows": len(cases) * REPEATS * len(judges) * len(template["groups"]),
        "source_sha256": {case: spec["sha256"] for case, spec in inventory.items()},
        "manifest_sha256": core.digest(MANIFEST_PATH.read_bytes()),
        "template_sha256": template_sha256,
        "profile_sha256": core.digest(full.judge_report.PROFILE_PATH.read_bytes()),
        "calibration_sha256": core.digest(multifacet.CALIBRATION_PATH.read_bytes()),
        "contract_sha256": core.digest(acceptance.CONTRACT_PATH.read_bytes()),
        "canonical_evidence_policy": canonical_evidence.POLICY_VERSION,
        "runner_sha256": core.digest(Path(__file__).read_bytes()),
        "method": "two readers + fact verifier; three independent evidence-anchor passes; deterministic 2-of-3 canonical evidence; deterministic profile-owned scores",
        "score_display_contract": "category_score is authoritative whole number; audit_pre_round_score is optional non-authoritative detail",
        "scope": "Research-only numeric/evidence gate. No production graph, checkpoint, migration, web UI, or private source changes.",
    }
    if not args.live and not args.resume:
        print(json.dumps(plan, indent=2))
        print("Ten-PDF semantic gate prepared; no provider calls.")
        return

    folder = (args.resume.resolve() if args.resume else
              ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ"))
    folder.mkdir(parents=True, exist_ok=True)
    prior_calls = {}
    facts = {}
    evidence = {}
    if args.resume:
        frozen_plan = core.read_json(folder / "plan.json")
        stable_plan = {key: value for key, value in plan.items() if key != "runner_sha256"}
        stable_frozen = {
            key: value for key, value in frozen_plan.items() if key != "runner_sha256"
        }
        if stable_plan != stable_frozen:
            raise AssertionError("Frozen ten-PDF semantic plan changed")
        plan = frozen_plan
        partial = core.read_json(folder / "partial.json")
        prior_calls = {call["task"]: call for call in partial["calls"]}
        facts = partial.get("facts", {})
        evidence = partial.get("evidence", {})
    else:
        core.save(folder / "plan.json", plan)

    sources = load_sources(inventory)
    core.MAX_CALLS = 400
    core.PROJECT = "trieval-ten-pdf-semantic-gate"
    harness = ResumeHarness(protocol, sources, folder, live=True, prior=prior_calls)
    for case in cases:
        for repeat in range(REPEATS):
            run_key = f"{case}/r{repeat}"
            source_facts = full.read_facts(harness, case, template, repeat)
            if (not source_facts["valid"]
                    and inventory[case]["role"] == "negative_control_template"
                    and all(reading is not None for reading in source_facts["readings"])):
                source_facts = {
                    **source_facts,
                    "valid": True,
                    "facts": [],
                    "empty_negative_control": True,
                }
            facts[run_key] = source_facts
            evidence[run_key] = {}
            if source_facts["valid"]:
                for group in template["groups"]:
                    evidence[run_key][group["id"]] = assess_category(
                        harness, case, repeat, group, source_facts, template_sha256
                    )
            core.save(folder / "partial.json", {
                "facts": facts, "evidence": evidence, "rows": [], "calls": harness.calls,
            })

    rows = []
    for case in cases:
        for repeat in range(REPEATS):
            for group in template["groups"]:
                record = evidence.get(f"{case}/r{repeat}", {}).get(group["id"], {}).get(
                    "canonical", {"publishable": False}
                )
                rows.extend(score_row(
                    case, repeat, judge, group, record, protocol, scoring, calibration
                ) for judge in judges)
    core.save(folder / "partial.json", {
        "facts": facts, "evidence": evidence, "rows": rows, "calls": harness.calls,
    })

    company_cases = [case for case, spec in inventory.items()
                     if spec["role"] == "company_pitch"]
    control_case = next(case for case, spec in inventory.items()
                        if spec["role"] == "negative_control_template")
    company_rows = [row for row in rows if row["case"] in company_cases]
    diversity = panel_diversity(company_rows, company_cases, template["groups"])
    spreads = repeat_spreads(rows, cases, judges, template["groups"])
    provider_failures = sum(call.get("status") != "complete" for call in harness.calls)
    anchor_repeat = exact_anchor_repeat_fraction(evidence, cases, template["groups"])
    canonical_records = [
        item["canonical"] for run in evidence.values() for item in run.values()
    ]
    citation_audit_criteria = sum(
        criterion["citation_disagreement"]
        for record in canonical_records for criterion in record["criteria"]
    )
    control_scores = [row["score"] for row in rows if row["case"] == control_case
                      and row["score"] is not None]
    gates = {
        "all_provider_calls_succeeded": provider_failures == 0
            and len(harness.calls) == expected_calls,
        "all_fact_reviews_valid": len(facts) == len(cases) * REPEATS
            and all(item["valid"] for item in facts.values()),
        "all_canonical_evidence_publishable": len(canonical_records)
            == len(cases) * REPEATS * len(template["groups"])
            and all(item["publishable"] for item in canonical_records),
        "exact_anchor_repeat_fraction_at_least_90_percent": anchor_repeat >= .9,
        "all_score_rows_available": len(rows) == plan["expected_score_rows"]
            and all(row["score"] is not None for row in rows),
        "p90_same_judge_repeat_spread_at_most_one": bool(spreads)
            and acceptance.percentile(spreads, .9) <= 1,
        "company_panels_use_at_least_four_scores": diversity["minimum_distinct_scores"] >= 4,
        "company_panels_avoid_single_score_dominance": diversity["maximum_dominant_fraction"] <= .4,
        "company_panels_avoid_adjacent_pair_collapse": diversity["maximum_adjacent_pair_fraction"] <= .7,
        "negative_control_has_no_diligence_or_high_conviction": bool(control_scores)
            and max(control_scores) <= 6,
    }
    summary = {
        "status": "passed_ten_pdf_numeric_evidence_gate" if all(gates.values())
                  else "failed_ten_pdf_numeric_evidence_gate",
        "passed": all(gates.values()),
        "production_approved": False,
        "gates": gates,
        "provider_calls": len(harness.calls),
        "provider_failures": provider_failures,
        "score_rows": len(rows),
        "exact_anchor_repeat_fraction": round(anchor_repeat, 4),
        "citation_audit_criteria": citation_audit_criteria,
        "same_judge_repeat_spread": {
            "series": len(spreads),
            "median": statistics.median(spreads) if spreads else None,
            "p90": acceptance.percentile(spreads, .9),
            "maximum": max(spreads) if spreads else None,
        },
        "company_panel_diversity": diversity,
        "negative_control_score_distribution": acceptance.score_distribution(control_scores),
        "limitations": [
            "This is an opinion-separation and evidence-stability gate, not a search for a consensus score.",
            "Three-pass canonicalization improves operational stability but does not prove factual correctness.",
            "Passing does not satisfy the separate integration, latency, cost, mobile, or owner-acceptance gates.",
        ],
    }
    core.save(folder / "bundle.json", {
        "facts": facts, "evidence": evidence, "rows": rows,
        "calls": harness.calls, "complete": True,
    })
    core.save(folder / "summary.json", summary)
    core.save(ROOT / "latest.json", {"run": str(folder.relative_to(core.ROOT))})
    print(json.dumps({key: value for key, value in summary.items()
                      if key != "company_panel_diversity"}, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
