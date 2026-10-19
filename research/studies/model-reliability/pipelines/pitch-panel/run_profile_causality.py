"""Controlled profile ablation: identical anonymous identity, different profile.

The live run uses two ambiguous traction controls and three repeats for each of
the early-stage, conservative-financial, and neutral profiles (18 calls). It
tests whether scores follow the supplied decision profile rather than a judge
name, role label, evidence-anchor change, or an aggregate scoring formula.
"""
from __future__ import annotations

import argparse
import json
import statistics
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from pydantic import create_model

import compare_algorithms as core
import full_rubric_benchmark as full
import run_pitch_challenges as challenges


ROOT = full.OUTPUT / "profile-causality"
CASES = ["calibration-forecast", "calibration-loi"]
PROFILE_KEYS = ["early_stage", "financial", "neutral"]


def anonymous_profiles(protocol, scoring_config):
    profiles = {}
    for key, judge_id in [("early_stage", "J101"), ("financial", "J102")]:
        profile = full.judge_report.judge_context(judge_id, protocol["judges"][judge_id], scoring_config,
                                                  category_id="evidence_traction")
        profile.update({"id": "ANON", "name": "Anonymous evaluator", "role": "Investment reviewer"})
        profiles[key] = profile
    profiles["neutral"] = {
        "id": "ANON",
        "name": "Anonymous evaluator",
        "role": "Investment reviewer",
        "expertise": "General early-stage investment evaluation",
        "personality": "Balanced, evidence-conscious, and explicit about uncertainty",
        "investment_strategy": "Advance when current evidence and upside are proportionate to the unresolved risks",
        "strictness": 3,
        "risk_tolerance": 3,
        "experience_level": 4,
        "industry_focus": ["General early stage"],
        "decision_style": "Balance credible upside against the directness and maturity of current evidence.",
        "rewards": ["source-grounded progress", "clear learning", "proportionate claims"],
        "penalizes": ["unsupported certainty", "ambiguous demand", "unbounded assumptions"],
        "uncertainty_policy": "Accepts bounded early uncertainty but does not treat forecasts or intent as achieved demand.",
        "advancement_policy": "Advance to diligence when a specific early signal and credible next test balance the unresolved risk; forecasts alone are insufficient.",
        "decision_responsibility": "Balance credible early demand against evidence maturity without assuming either optimism or conservatism.",
        "category_decision_contract": "Specific observed use or paid demand can justify diligence when limitations and the next test are explicit. Forecasts alone cannot exceed watch."
    }
    return profiles


def causal_checks(rows):
    checks = []
    for case in CASES:
        series = {key: [row["score"] for row in sorted(rows, key=lambda item: item["repeat"])
                        if row["case"] == case and row["profile"] == key]
                  for key in PROFILE_KEYS}
        valid = all(len(values) == 3 and all(value is not None for value in values)
                    for values in series.values())
        medians = {key: statistics.median(values) if valid else None for key, values in series.items()}
        spreads = {key: round(max(values)-min(values), 1) if valid else None
                   for key, values in series.items()}
        gap = round(medians["early_stage"]-medians["financial"], 1) if valid else None
        max_profile_noise = max(spreads["early_stage"], spreads["financial"]) if valid else None
        neutral_between = bool(valid and medians["financial"] <= medians["neutral"] <= medians["early_stage"])
        checks.append({
            "case": case,
            "scores": series,
            "medians": medians,
            "spreads": spreads,
            "early_stage_minus_financial": gap,
            "neutral_between_profiles": neutral_between,
            "passed": bool(valid and gap >= 1 and gap > max_profile_noise and neutral_between),
            "hypothesis": "Under one anonymous identity, the risk-tolerant early-stage profile scores ambiguous traction above the conservative financial profile, with the neutral profile between them."
        })
    return checks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true")
    mode.add_argument("--replay", type=Path)
    args = parser.parse_args()

    manifest = challenges.prepare()
    if not args.live and not args.replay:
        print("18-call anonymous-profile causality gate prepared; no provider calls.")
        return

    protocol = core.read_json(core.BASELINE / "protocol.json")
    scoring_config = full.judge_report.load_scoring_config()
    profiles = anonymous_profiles(protocol, scoring_config)
    template = core.read_json(full.TEMPLATE_PATH)
    criterion = next(item for group in template["groups"] for item in group["criteria"]
                     if item["id"] == "traction_validation")
    group = {"id": "traction_component", "purpose": "Traction criterion causal profile test",
             "criteria": [{**criterion, "weight": 100}]}
    sources = {case: full.pdf_source(core.ROOT / manifest[case]["path"], "assistant_authored_control")
               for case in CASES}
    schedule = [(case, profile, repeat) for case in CASES for profile in PROFILE_KEYS for repeat in range(3)]
    core.MAX_CALLS = 30
    core.PROJECT = "trieval-profile-causality"
    folder = args.replay or ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True, exist_ok=True)
    plan = {
        "model": core.MODEL,
        "schedule": schedule,
        "profiles": profiles,
        "profile_source_version": scoring_config["version"],
        "profile_source_sha256": core.digest(full.judge_report.PROFILE_PATH.read_bytes()),
        "source_sha256": core.digest(Path(__file__).read_bytes()),
        "engine_sha256": core.digest(Path(full.__file__).read_bytes()),
        "sources": {key: {field: value for field, value in source.items() if field != "units"}
                    for key, source in sources.items()},
        "human_reference_labels": False,
        "claim": "Causal prompt-component test: one anonymous identity receives alternate complete decision profiles."
    }
    saved = None
    if args.replay:
        saved_plan = core.read_json(folder / "plan.json")
        assert plan == saved_plan, "Frozen causality gate changed"
        saved = {call["task"]: call for call in core.read_json(folder / "bundle.json")["calls"]}
    else:
        core.save(folder / "plan.json", plan)
    harness = core.Harness(protocol, sources, folder, args.live, saved)

    def task(case, profile_key, repeat):
        refs = Literal[tuple(unit["id"] for unit in sources[case]["units"])]
        decision = create_model("CausalTractionDecision", __base__=full.Decision,
                                criterion_id=(Literal["traction_validation"], ...),
                                evidence_ids=(list[refs], ...))
        schema = create_model("CausalTractionResponse", __base__=full.CategoryAnswer,
                              criteria=(list[decision], ...))
        profile = profiles[profile_key]
        answer = harness.ask(f"{case}/{profile_key}/r{repeat}", case, schema,
                             full.JUDGE_RULES + "\nYOUR JUDGE PROFILE: " + json.dumps(profile),
                             json.dumps({"category": group, "judge_profile": profile,
                                         "category_decision_contract": profile["category_decision_contract"],
                                         "facts": []}))
        errors = full.structural_errors(answer, group, sources[case])
        item = (answer or {}).get("criteria", [None])[0]
        level = item["level"] if item and not errors and item["status"] == "assessable" else None
        score = answer["category_score"] if answer and not errors else None
        expected = manifest[case]
        return {"case": case, "profile": profile_key, "repeat": repeat, "answer": answer,
                "level": level, "score": score, "errors": errors,
                "evidence_passed": bool(level is not None and expected["expected_min_level"] <= level <= expected["expected_max_level"])}

    with ThreadPoolExecutor(max_workers=core.CONCURRENCY) as executor:
        rows = list(executor.map(lambda item: task(*item), schedule))
    checks = causal_checks(rows)
    summary = {
        "calls": len(harness.calls),
        "provider_failures": sum(call["status"] != "complete" for call in harness.calls),
        "evidence_checks": len(rows),
        "evidence_passed": sum(row["evidence_passed"] for row in rows),
        "causal_checks": checks,
        "causal_gate_passed": bool(all(check["passed"] for check in checks)
                                   and all(row["evidence_passed"] for row in rows)
                                   and all(not row["errors"] for row in rows)
                                   and all(call["status"] == "complete" for call in harness.calls)),
        "estimated_usd": sum(call.get("estimated_usd", 0) for call in harness.calls),
        "human_labels": 0,
        "caution": "This isolates complete profile instructions under an anonymous identity; it does not isolate one trait or establish human scoring accuracy."
    }
    if args.replay:
        assert harness.used == set(saved)
        assert summary == core.read_json(folder / "summary.json")
        print("Profile-causality gate replayed exactly; no provider calls.")
        return
    core.save(folder / "bundle.json", {"rows": rows, "calls": harness.calls, "complete": True})
    core.save(folder / "summary.json", summary)
    full.verify_traces(harness, folder)
    core.save(ROOT / "latest.json", {"run": str(folder.relative_to(core.ROOT))})
    print(json.dumps(summary, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
