"""Stable judge-owned report contract for the research pitch-panel candidate.

The report deliberately has no panel average, overall score, ranking, or consensus
score. Every number belongs to one judge and one rubric category. This module is
provider-free so saved research runs can be rendered and tested offline.
"""
from __future__ import annotations

import json
from pathlib import Path


REPORT_VERSION = "judge-owned-pitch-report-v4"
PROFILE_PATH = Path(__file__).with_name("judge-scoring-profiles.json")
CATEGORY_IDS = {
    "investor_readiness", "evidence_traction", "narrative_emotion",
    "risk_execution", "visual_deck_quality",
}
FORBIDDEN_AGGREGATE_KEYS = {
    "overall_score",
    "panel_score",
    "panel_average",
    "average_score",
    "category_average",
    "consensus_score",
}


def load_scoring_config(path: Path = PROFILE_PATH):
    config = json.loads(path.read_text())
    errors = scoring_config_errors(config)
    if errors:
        raise ValueError("Invalid judge scoring profiles: " + "; ".join(errors))
    return config


def scoring_config_errors(config, expected_judges=None):
    errors = []
    judges = config.get("judges", {})
    if not config.get("version"):
        errors.append("missing version")
    if not judges:
        errors.append("missing judges")
    method = config.get("score_method", {})
    if method.get("score_type") != "whole_number" or method.get("verdict_bands") != {
        "reject": [1, 2], "hold": [3, 4], "watch": [5, 6],
        "diligence": [7, 8], "high_conviction": [9, 10],
    }:
        errors.append("invalid score method")
    if expected_judges is not None and set(judges) != set(expected_judges):
        errors.append("judge identities do not match")
    for judge_id, traits in judges.items():
        for key in ("strictness", "risk_tolerance", "experience_level"):
            value = traits.get(key)
            if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= 5:
                errors.append(f"{judge_id} invalid {key}")
        focus = traits.get("industry_focus")
        if not isinstance(focus, list) or not focus or not all(isinstance(item, str) and item.strip() for item in focus):
            errors.append(f"{judge_id} invalid industry_focus")
        for key in ("decision_style", "uncertainty_policy", "advancement_policy"):
            value = traits.get(key)
            if not isinstance(value, str) or not value.strip():
                errors.append(f"{judge_id} invalid {key}")
        for key in ("rewards", "penalizes"):
            value = traits.get(key)
            if not isinstance(value, list) or not value or not all(isinstance(item, str) and item.strip() for item in value):
                errors.append(f"{judge_id} invalid {key}")
        if not isinstance(traits.get("decision_responsibility"), str) or not traits["decision_responsibility"].strip():
            errors.append(f"{judge_id} invalid decision_responsibility")
        contracts = traits.get("category_decision_contracts")
        if not isinstance(contracts, dict) or set(contracts) != CATEGORY_IDS:
            errors.append(f"{judge_id} invalid category_decision_contracts")
        elif not all(isinstance(value, str) and value.strip() for value in contracts.values()):
            errors.append(f"{judge_id} empty category_decision_contract")
    return errors


def judge_context(judge_id, profile, scoring_config, category_id=None):
    """Return only the identity and traits that one isolated judge may receive."""
    traits = scoring_config["judges"][judge_id]
    context = {
        "id": judge_id,
        "name": profile["name"],
        "role": profile["role"],
        "expertise": profile["expertise"],
        "personality": profile["personality"],
        "investment_strategy": profile["investment_strategy"],
        "strictness": traits["strictness"],
        "risk_tolerance": traits["risk_tolerance"],
        "experience_level": traits["experience_level"],
        "industry_focus": traits["industry_focus"],
        "decision_style": traits["decision_style"],
        "rewards": traits["rewards"],
        "penalizes": traits["penalizes"],
        "uncertainty_policy": traits["uncertainty_policy"],
        "advancement_policy": traits["advancement_policy"],
        "decision_responsibility": traits["decision_responsibility"],
    }
    if category_id is None:
        context["category_decision_contracts"] = traits["category_decision_contracts"]
    else:
        context["category_decision_contract"] = traits["category_decision_contracts"][category_id]
    return context


def _source_metadata(source):
    if not source:
        return None
    allowed = ("kind", "provenance", "path", "sha256", "coverage", "limits", "evidence_sha256")
    return {key: source[key] for key in allowed if key in source}


def _category_entry(group, row):
    answer = (row or {}).get("answer") or {}
    raw_score = (row or {}).get("score")
    if raw_score != answer.get("category_score"):
        raw_score = None
    audit_passed = (row or {}).get("audit_passed") is True
    if raw_score is None:
        status = "unavailable"
    elif audit_passed:
        status = "validated"
    else:
        status = "needs_review"

    decisions = {item["criterion_id"]: item for item in answer.get("criteria", [])}
    audit = (row or {}).get("criterion_audit", {})
    criteria = []
    for criterion in group["criteria"]:
        item = decisions.get(criterion["id"])
        if not item:
            criteria.append({
                "id": criterion["id"],
                "name": criterion["name"],
                "weight": criterion["weight"],
                "status": "unavailable",
                "evidence_level": None,
                "audit_status": "not_run",
                "evidence_kind": "not_supplied",
                "evidence_ids": [],
                "observation": "No valid judge decision was returned.",
                "reason": "The agent does not replace a missing result with zero.",
            })
            continue
        criteria.append({
            "id": criterion["id"],
            "name": criterion["name"],
            "weight": criterion["weight"],
            "status": item["status"],
            "evidence_level": item["level"],
            "audit_status": audit.get(criterion["id"], "not_run"),
            "evidence_kind": item["evidence_kind"],
            "evidence_ids": item["evidence_ids"],
            "observation": item["observation"],
            "reason": item["reason"],
        })

    return {
        "id": group["id"],
        "name": group["name"],
        "verdict": answer.get("category_verdict") if audit_passed else None,
        "provisional_verdict": answer.get("category_verdict") if raw_score is not None and not audit_passed else None,
        "policy_result": answer.get("policy_result") if audit_passed else None,
        "decisive_policy_test": answer.get("decisive_policy_test"),
        "score": raw_score if audit_passed else None,
        "provisional_score": raw_score if raw_score is not None and not audit_passed else None,
        "score_status": status,
        "score_audit_status": (row or {}).get("score_audit", "not_run"),
        "score_rationale": answer.get("score_rationale"),
        "score_evidence_ids": answer.get("score_evidence_ids", []),
        "confidence": answer.get("confidence"),
        "perspective": answer.get("perspective"),
        "lens_effect": answer.get("lens_effect"),
        "main_concern": answer.get("main_concern"),
        "next_test": answer.get("next_test"),
        "errors": (row or {}).get("errors", ["Missing judge/category result"]),
        "criteria": criteria,
    }


def build_report(*, case, repeat, template, profiles, scoring_config, judge_ids, rows, source=None):
    """Build one report for one submission and one repeat from isolated rows."""
    selected = [row for row in rows if row["case"] == case and row["repeat"] == repeat]
    lookup = {}
    for row in selected:
        key = (row["judge"], row["group"])
        if key in lookup:
            raise ValueError(f"Duplicate judge/category row: {key}")
        lookup[key] = row

    evaluations = []
    for judge_id in judge_ids:
        profile = judge_context(judge_id, profiles[judge_id], scoring_config)
        categories = [
            _category_entry(group, lookup.get((judge_id, group["id"])))
            for group in template["groups"]
        ]
        evaluations.append({"judge": profile, "categories": categories})

    matrix_rows = []
    for group in template["groups"]:
        cells = []
        for evaluation in evaluations:
            category = next(item for item in evaluation["categories"] if item["id"] == group["id"])
            cells.append({
                "judge_id": evaluation["judge"]["id"],
                "score": category["score"],
                "provisional_score": category["provisional_score"],
                "status": category["score_status"],
            })
        matrix_rows.append({"category_id": group["id"], "category_name": group["name"], "cells": cells})

    report = {
        "contract_version": REPORT_VERSION,
        "research_status": "Candidate output contract; opinion-separation validation is complete, while production integration remains separate.",
        "input": {
            "case_id": case,
            "repeat": repeat,
            "source": _source_metadata(source),
            "rubric_version": template["version"],
            "judge_profile_version": scoring_config["version"],
            "judge_ids": list(judge_ids),
        },
        "score_policy": {
            "scale": {"minimum": template["min_score"], "maximum": template["max_score"]},
            "ownership": "Every score belongs to exactly one judge and one category.",
            "derivation": "A shared evidence layer drafts and independently adjudicates the auditable criterion levels before scoring. Every judge applies a category-specific decision contract, chooses an ordinal verdict, then directly chooses a whole-number score inside that verdict band; no numerical formula converts evidence levels into scores.",
            "verdict_bands": scoring_config["score_method"]["verdict_bands"],
            "aggregation": "none",
            "validated_score": "Shown only when every criterion and the profile-grounded score rationale pass the model audit.",
            "provisional_score": "Retained for diagnosis when an audit flags evidence or the score rationale; it is not a validated result.",
            "missing_result": "Shown as unavailable, never converted to zero.",
        },
        "matrix": {
            "judge_columns": [
                {"id": item["judge"]["id"], "name": item["judge"]["name"], "role": item["judge"]["role"]}
                for item in evaluations
            ],
            "category_rows": matrix_rows,
        },
        "judge_evaluations": evaluations,
    }
    errors = report_errors(report, template, judge_ids)
    if errors:
        raise ValueError("Invalid judge-owned report: " + "; ".join(errors))
    return report


def report_errors(report, template, judge_ids):
    errors = []

    def walk(value):
        if isinstance(value, dict):
            for key, child in value.items():
                if key in FORBIDDEN_AGGREGATE_KEYS:
                    errors.append("forbidden aggregate key: " + key)
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    walk(report)
    if report.get("contract_version") != REPORT_VERSION:
        errors.append("contract version")
    evaluations = report.get("judge_evaluations", [])
    if [item.get("judge", {}).get("id") for item in evaluations] != list(judge_ids):
        errors.append("judge ordering or coverage")
    expected_categories = [group["id"] for group in template["groups"]]
    for item in evaluations:
        if [category.get("id") for category in item.get("categories", [])] != expected_categories:
            errors.append(item.get("judge", {}).get("id", "unknown") + " category coverage")
    return errors


def render_markdown(report):
    """Render the complete report as a readable, drill-down Markdown artifact."""
    def clean(value):
        if value is None:
            return "—"
        return str(value).replace("|", "\\|").replace("\n", " ")

    lines = [
        f"# Judge-owned pitch evaluation — {clean(report['input']['case_id'])}",
        "",
        "> Research candidate. There is no panel average, consensus score, ranking, or overall score.",
        "",
    ]
    if report["input"].get("rendered_from_saved_run"):
        lines.extend([
            f"> Offline preview from saved run `{clean(report['input']['rendered_from_saved_run'])}`; "
            "no new model evaluation was performed. Legacy derived scores are withheld because they are not direct judge-owned decisions.",
            "",
        ])
    lines.extend(["## Judge × category score matrix", ""])
    judges = report["matrix"]["judge_columns"]
    lines.append("| Category | " + " | ".join(clean(judge["name"]) for judge in judges) + " |")
    lines.append("|---|" + "|".join("---:" for _ in judges) + "|")
    for row in report["matrix"]["category_rows"]:
        cells = []
        for cell in row["cells"]:
            if cell["score"] is not None:
                cells.append(str(cell['score']))
            elif cell["provisional_score"] is not None:
                cells.append(f"{cell['provisional_score']}†")
            else:
                cells.append("—")
        lines.append("| " + clean(row["category_name"]) + " | " + " | ".join(cells) + " |")
    lines.extend([
        "",
        "† Provisional: criterion grounding or the score rationale was flagged or not audited. The full details remain visible for review.",
        "",
    ])

    for evaluation in report["judge_evaluations"]:
        judge = evaluation["judge"]
        lines.extend([
            f"## {clean(judge['name'])} — {clean(judge['role'])}",
            "",
            f"Strictness {judge['strictness']}/5 · Risk tolerance {judge['risk_tolerance']}/5 · "
            f"Experience {judge['experience_level']}/5",
            "",
            f"**Expertise:** {clean(judge['expertise'])}",
            "",
            f"**Personality:** {clean(judge['personality'])}",
            "",
            f"**Decision style:** {clean(judge['decision_style'])}",
            "",
            f"**Uncertainty policy:** {clean(judge['uncertainty_policy'])}",
            "",
            f"**Advancement policy:** {clean(judge['advancement_policy'])}",
            "",
        ])
        for category in evaluation["categories"]:
            if category["score"] is not None:
                score = f"{category['score']}/10 — {category['verdict'].replace('_', ' ')}, validated"
            elif category["provisional_score"] is not None:
                verdict = (category['provisional_verdict'] or 'unavailable').replace('_', ' ')
                score = f"{category['provisional_score']}/10 — {verdict}, provisional, needs review"
            else:
                score = "Unavailable"
            lines.extend([
                f"### {clean(category['name'])}: {score}",
                "",
                f"**Decision test:** {clean(category['decisive_policy_test'])}",
                "",
                f"**Policy result:** {clean(category['policy_result'])}",
                "",
                f"**Judge perspective:** {clean(category['perspective'])}",
                "",
                f"**How the lens affected this judgment:** {clean(category['lens_effect'])}",
                "",
                f"**Why this judge chose this score:** {clean(category['score_rationale'])}",
                "",
                f"**Score evidence:** {clean(', '.join(category['score_evidence_ids']))}",
                "",
                f"**Main concern:** {clean(category['main_concern'])}",
                "",
                f"**Next test:** {clean(category['next_test'])}",
                "",
                "| Criterion | Evidence level | Audit | Evidence | Judgment |",
                "|---|---:|---|---|---|",
            ])
            for criterion in category["criteria"]:
                anchor = "—" if criterion["evidence_level"] is None else f"L{criterion['evidence_level']} / 4"
                evidence = ", ".join(criterion["evidence_ids"]) or "—"
                judgment = f"{criterion['observation']} {criterion['reason']}"
                lines.append(
                    f"| {clean(criterion['name'])} | {anchor} | {clean(criterion['audit_status'])} | "
                    f"{clean(evidence)} | {clean(judgment)} |"
                )
            lines.append("")
    return "\n".join(lines).rstrip() + "\n"
