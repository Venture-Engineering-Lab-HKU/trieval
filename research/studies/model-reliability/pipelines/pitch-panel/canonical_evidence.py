"""Deterministically stabilize shared rubric evidence before judge scoring.

This module does not average judge opinions.  It resolves repeated factual anchor
classifications for the shared evidence layer, records disagreements, and refuses
to publish a score when the evidence passes do not establish a safe majority.
"""
from __future__ import annotations

from collections import Counter
import statistics
from typing import Iterable

import compare_algorithms as core


POLICY_VERSION = "canonical-evidence-v2"
REQUIRED_PASSES = 3
MAJORITY = 2


def cache_key(source_sha256: str, template_sha256: str,
              policy_version: str = POLICY_VERSION) -> str:
    return core.digest({
        "source_sha256": source_sha256,
        "template_sha256": template_sha256,
        "evidence_policy_version": policy_version,
    })


def cache_matches(record: dict, source_sha256: str, template_sha256: str,
                  policy_version: str = POLICY_VERSION) -> bool:
    expected = {
        "source_sha256": source_sha256,
        "template_sha256": template_sha256,
        "evidence_policy_version": policy_version,
        "cache_key": cache_key(source_sha256, template_sha256, policy_version),
    }
    return all(record.get(key) == value for key, value in expected.items())


def _decision_map(assessment: dict | None) -> dict[str, dict]:
    decisions = (assessment or {}).get("criteria", [])
    result: dict[str, dict] = {}
    for decision in decisions:
        criterion_id = decision.get("criterion_id")
        if criterion_id in result:
            raise ValueError(f"Duplicate criterion decision: {criterion_id}")
        result[criterion_id] = decision
    return result


def _deterministic_text(decisions: Iterable[dict], field: str) -> str:
    values = sorted({str(item.get(field, "")).strip() for item in decisions
                     if str(item.get(field, "")).strip()})
    return values[0] if values else ""


def canonicalize(assessments: list[dict | None], criterion_ids: list[str],
                 source_sha256: str, template_sha256: str,
                 policy_version: str = POLICY_VERSION) -> dict:
    """Return a stable shared-evidence record or an explicit review requirement.

    Exactly three independent passes are required. A criterion is publishable
    when the passes establish a majority status/level or a complete ordinal
    median. Evidence-kind and citation disagreement remain visible audit flags;
    they do not erase an otherwise resolved ordinal decision. Input order cannot
    affect the result.
    """
    if len(assessments) != REQUIRED_PASSES:
        raise ValueError(f"Expected {REQUIRED_PASSES} evidence passes")
    if len(set(criterion_ids)) != len(criterion_ids):
        raise ValueError("Criterion IDs must be unique")
    mapped = [_decision_map(item) for item in assessments]
    results = []
    canonical_criteria = []
    for criterion_id in criterion_ids:
        votes = [item.get(criterion_id) for item in mapped]
        missing_passes = [index for index, vote in enumerate(votes) if vote is None]
        present = [vote for vote in votes if vote is not None]
        anchors = Counter((vote.get("status"), vote.get("level")) for vote in present)
        winning_anchor, winning_count = (anchors.most_common(1)[0] if anchors else (None, 0))
        resolution = "majority"
        audit_flags = []
        if winning_count < MAJORITY:
            statuses = {vote.get("status") for vote in present}
            levels = [vote.get("level") for vote in present]
            if (len(present) == REQUIRED_PASSES and statuses == {"assessable"}
                    and all(isinstance(level, int) for level in levels)):
                winning_anchor = ("assessable", int(statistics.median(levels)))
                winning_count = levels.count(winning_anchor[1])
                resolution = "ordinal_median"
                audit_flags.append("no_anchor_majority")
        supporting = [vote for vote in present
                      if (vote.get("status"), vote.get("level")) == winning_anchor]
        kinds = Counter(vote.get("evidence_kind") for vote in supporting)
        winning_kind, kind_count = (kinds.most_common(1)[0] if kinds else (None, 0))
        citation_sets = [set(vote.get("evidence_ids", [])) for vote in supporting]
        citation_intersection = set.intersection(*citation_sets) if citation_sets else set()
        citation_union = set().union(*citation_sets) if citation_sets else set()
        reasons = []
        if missing_passes:
            reasons.append("missing_evidence_pass")
        if winning_count < MAJORITY and resolution != "ordinal_median":
            reasons.append("no_anchor_majority")
        resolved = winning_count >= MAJORITY or resolution == "ordinal_median"
        if (resolved
                and (winning_anchor[0] != "assessable" or winning_anchor[1] is None)):
            reasons.append("criterion_not_assessable")
        if kind_count < MAJORITY:
            audit_flags.append("evidence_kind_disagreement")
        citation_disagreement = bool(supporting and not citation_intersection)
        if citation_disagreement:
            audit_flags.append("citation_disagreement")
        needs_review = bool(reasons)
        decision = None
        if resolved:
            decision = {
                "criterion_id": criterion_id,
                "status": winning_anchor[0],
                "level": winning_anchor[1],
                "evidence_kind": winning_kind,
                "evidence_ids": sorted(citation_intersection or citation_union),
                "observation": _deterministic_text(supporting, "observation"),
                "reason": _deterministic_text(supporting, "reason"),
            }
        results.append({
            "criterion_id": criterion_id,
            "decision": decision,
            "anchor_votes": [
                {"status": vote.get("status"), "level": vote.get("level")}
                if vote else None for vote in votes
            ],
            "majority_count": winning_count,
            "resolution": resolution,
            "citation_disagreement": citation_disagreement,
            "audit_flags": audit_flags,
            "needs_human_review": needs_review,
            "review_reasons": reasons,
        })
        if decision is not None and not needs_review:
            canonical_criteria.append(decision)

    record = {
        "source_sha256": source_sha256,
        "template_sha256": template_sha256,
        "evidence_policy_version": policy_version,
        "cache_key": cache_key(source_sha256, template_sha256, policy_version),
        "pass_count": len(assessments),
        "criteria": results,
        "canonical_criteria": canonical_criteria,
        "needs_human_review": any(item["needs_human_review"] for item in results),
        "citation_audit_required": any(item["citation_disagreement"] for item in results),
    }
    record["publishable"] = (
        not record["needs_human_review"]
        and len(canonical_criteria) == len(criterion_ids)
    )
    return record
