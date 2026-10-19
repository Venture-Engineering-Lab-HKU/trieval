"""Run the full five-category, ten-judge candidate on a synthetic complete deck.

Three repeats exercise source reading, fact verification, 150 independent direct
category scores, category audits, judge-owned reports, failure handling, cost,
and repeatability. This is the automated full-agent gate; real-source and human
gates remain separate requirements in final-product-acceptance.json.
"""
from __future__ import annotations

import argparse
import copy
import html
import json
import math
import statistics
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import pymupdf

import compare_algorithms as core
import full_rubric_benchmark as full


ROOT = full.OUTPUT / "final-product-acceptance"
CONTRACT_PATH = Path(__file__).with_name("final-product-acceptance.json")
CASE = "stockwise-synthetic-complete"
REPEATS = 3

SLIDES = [
    {
        "kicker": "01 · Company",
        "title": "Stockwise",
        "body": "<p class='lead'>Inventory ordering assistance for neighborhood shops.</p><p>A shop owner uploads a stock sheet. Stockwise matches supplier availability and returns a grouped replenishment order. The owner is the buyer and starts a direct monthly subscription after a product demonstration.</p>"
    },
    {
        "kicker": "02 · Problem evidence",
        "title": "Ordering work is fragmented",
        "body": "<p>In 12 founder interviews conducted in September 2026, nine shop owners reported spending 2-4 hours weekly cross-checking stock sheets, supplier lists, and messages.</p><ul><li>Interview count and month are supplied.</li><li>Interview notes are not attached.</li><li>No claim is made that this sample represents every shop.</li></ul>"
    },
    {
        "kicker": "03 · Product workflow",
        "title": "One order from three steps",
        "body": "<table class='steps'><tr><td><b>1 · Upload</b></td><td><b>2 · Match</b></td><td><b>3 · Review order</b></td></tr></table><p>A working prototype reads a shop stock sheet, compares three supplier availability files, and presents a grouped order for owner review. Four shops used the prototype for six weeks; no time-saving measurement was collected.</p>"
    },
    {
        "kicker": "04 · Market",
        "title": "A defined first beachhead",
        "body": "<p>The first segment is independent convenience shops in one city.</p><table><tr><th>Directory listings</th><td>6,100</td></tr><tr><th>Estimated independent share</th><td>50%</td></tr><tr><th>Beachhead estimate</th><td>≈3,000 shops</td></tr></table><p class='note'>The 50% filter is a founder assumption. A 2025 trade-association summary estimates 100,000 similar shops regionally; the source document is not attached.</p>"
    },
    {
        "kicker": "05 · Achieved traction",
        "title": "40 shops pay today",
        "body": "<table class='metrics'><tr><td><strong>40</strong><span>paying shops</span></td><td><strong>$30</strong><span>monthly price</span></td><td><strong>75%</strong><span>month-three retention</span></td></tr></table><p>Thirty of the original 40 paying shops remained active and paying after three months. The figures come from subscription billing and weekly activity records. The underlying records are not attached and no independent audit was performed.</p>"
    },
    {
        "kicker": "06 · Commercial model",
        "title": "Simple subscription, early economics",
        "body": "<table><tr><th>Current monthly recurring revenue</th><td>$1,200</td></tr><tr><th>Estimated variable service cost</th><td>$10 / shop / month</td></tr><tr><th>Estimated contribution</th><td>$20 / shop / month</td></tr><tr><th>Observed acquisition spend</th><td>$720 for 15 paying shops</td></tr><tr><th>Observed CAC for that campaign</th><td>$48</td></tr></table><p class='note'>Revenue is based on billing records. Service cost is a forecast, not an achieved margin. Founder time is excluded.</p>"
    },
    {
        "kicker": "07 · Go-to-market",
        "title": "Three channels, uneven proof",
        "body": "<table><tr><th>Owner referrals</th><td>15 paying shops</td></tr><tr><th>Founder field visits</th><td>12 paying shops</td></tr><tr><th>Association demonstration</th><td>13 paying shops</td></tr></table><p>All 27 prospects in the tracked sales-cycle sample reached payment; their median first-contact-to-payment time was 18 days. Channel-level labor cost and repeat campaign conversion are not yet measured.</p>"
    },
    {
        "kicker": "08 · Team and raise",
        "title": "$500k for an 18-month proof plan",
        "body": "<p>The technical founder spent three years building inventory software and reports shipping a stock-sync feature used by 120 shops at a prior employer; no reference is attached. The operations cofounder managed a wholesaler for five years. No dedicated sales lead is hired.</p><table class='steps'><tr><td><b>45% product</b></td><td><b>35% sales</b></td><td><b>20% operations</b></td></tr></table><p>Over 18 months, the technical founder owns two live supplier integrations; the planned sales lead owns growth to 150 paying shops; and the operations cofounder owns at least 70% month-three retention. The growth plan depends on hiring that sales lead by month four; if the hire slips by two months, the founders will delay the second-city launch.</p>"
    },
    {
        "kicker": "09 · Competition and risk",
        "title": "Useful workflow, limited moat",
        "body": "<p>Alternatives include spreadsheets, individual wholesaler portals, and generic retail ERP systems. Stockwise differentiates through cross-supplier matching for small shops.</p><ul><li>No patent, exclusive supplier contract, or proprietary data advantage exists.</li><li>The working prototype currently requires the shop owner to review every proposed item and quantity before an order can be submitted.</li><li>Encryption, access controls, and deletion policies are planned but not yet implemented or tested.</li></ul>"
    },
    {
        "kicker": "10 · Decision boundary",
        "title": "What remains unproven",
        "body": "<p>The current evidence comes from one city, one 40-shop cohort, internal records, and a short three-month window. Retention, acquisition cost, and service cost have not been independently checked.</p><p class='lead'>The next decision gate is a second 100-shop cohort with supplied billing exports, measured channel costs, and six-month retention.</p>"
    }
]


def prepare_source():
    input_dir = ROOT / "inputs"
    input_dir.mkdir(parents=True, exist_ok=True)
    content_sha = core.digest(SLIDES)
    path = input_dir / f"stockwise-{content_sha[:16]}.pdf"
    if not path.exists():
        doc = pymupdf.open()
        css = """
        body { font-family: sans-serif; color: #0e0f0c; font-size: 18px; line-height: 1.45; }
        .slide { padding: 8px 12px; }
        .kicker { color: #356718; font-size: 12px; font-weight: bold; letter-spacing: 1.6px; }
        h1 { font-size: 35px; line-height: 1.08; margin: 15px 0 20px; }
        p { margin: 0 0 15px; } .lead { font-size: 23px; font-weight: bold; }
        .note { color: #545b51; font-size: 14px; } ul { padding-left: 25px; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; }
        th, td { border-bottom: 1px solid #cbd7c4; padding: 9px 5px; text-align: left; }
        td { text-align: right; font-weight: bold; }
        .steps, .metrics { margin: 15px 0 22px; border-collapse: separate; border-spacing: 8px; }
        .steps td, .metrics td { width: 33%; background: #e2f6d5; border: 0; border-radius: 10px; padding: 15px; text-align: left; }
        .metrics strong, .metrics span { display: block; } .metrics strong { font-size: 30px; }
        .metrics span { color: #356718; font-size: 12px; font-weight: bold; text-transform: uppercase; }
        """
        for slide in SLIDES:
            page = doc.new_page(width=960, height=540)
            markup = (f"<div class='slide'><div class='kicker'>{html.escape(slide['kicker'])}</div>"
                      f"<h1>{html.escape(slide['title'])}</h1>{slide['body']}</div>")
            spare = page.insert_htmlbox(pymupdf.Rect(48, 38, 912, 505), markup, css=css)
            remaining = spare[0] if isinstance(spare, tuple) else spare
            if remaining < 0:
                raise ValueError(f"Synthetic slide overflow: {slide['title']}")
        doc.save(path)
        doc.close()
    source = full.pdf_source(path, "assistant_authored_full_acceptance_control")
    source["limits"].extend([
        "Synthetic company; no human reference score",
        "Claims are deliberately mixed in maturity so profiles have legitimate room to disagree"
    ])
    return path, source, content_sha


def percentile(values, fraction):
    ordered = sorted(values)
    return ordered[max(0, math.ceil(len(ordered) * fraction) - 1)] if ordered else None


def score_distribution(values):
    """Describe concentration without confusing repeatability with diversity."""
    scores = [score for score in values if score is not None]
    if not scores:
        return {
            "count": 0,
            "counts": {},
            "distinct_scores": 0,
            "range": None,
            "dominant_fraction": None,
            "maximum_adjacent_pair_fraction": None,
            "effective_score_count": None,
            "unequal_pair_fraction": None,
        }
    counts = {score: scores.count(score) for score in sorted(set(scores))}
    probabilities = [count / len(scores) for count in counts.values()]
    entropy = -sum(probability * math.log(probability) for probability in probabilities)
    pairs = len(scores) * (len(scores) - 1) / 2
    equal_pairs = sum(count * (count - 1) / 2 for count in counts.values())
    adjacent = max(
        (counts.get(score, 0) + counts.get(score + 1, 0)) / len(scores)
        for score in range(1, 10)
    )
    return {
        "count": len(scores),
        "counts": {str(score): count for score, count in counts.items()},
        "distinct_scores": len(counts),
        "range": round(max(scores) - min(scores), 2),
        "dominant_fraction": round(max(counts.values()) / len(scores), 3),
        "maximum_adjacent_pair_fraction": round(adjacent, 3),
        "effective_score_count": round(math.exp(entropy), 3),
        "unequal_pair_fraction": round(1 - equal_pairs / pairs, 3) if pairs else 0,
    }


def acceptance_metrics(rows, template, judges, repeats=REPEATS):
    score_series = []
    for judge in judges:
        for group in template["groups"]:
            selected = sorted((row for row in rows if row["judge"] == judge and row["group"] == group["id"]),
                              key=lambda row: row["repeat"])
            scores = [row["score"] for row in selected]
            valid = len(scores) == repeats and all(score is not None for score in scores)
            score_series.append({"judge": judge, "group": group["id"], "scores": scores,
                                 "spread": round(max(scores)-min(scores), 1) if valid else None})
    valid_spreads = [item["spread"] for item in score_series if item["spread"] is not None]

    level_series = []
    for group in template["groups"]:
        for criterion in group["criteria"]:
            levels = []
            for repeat in range(repeats):
                row = next((item for item in rows if item["group"] == group["id"]
                            and item["repeat"] == repeat), None)
                decision = next((item for item in ((row or {}).get("answer") or {}).get("criteria", [])
                                 if item["criterion_id"] == criterion["id"]), None)
                levels.append((decision or {}).get("level"))
            level_series.append({"group": group["id"], "criterion": criterion["id"], "levels": levels,
                                 "exact": len(levels) == repeats and None not in levels and len(set(levels)) == 1})

    category_spreads = []
    category_diversity = []
    for group in template["groups"]:
        per_repeat = []
        repeat_distributions = []
        for repeat in range(repeats):
            values = [row["score"] for row in rows if row["group"] == group["id"]
                      and row["repeat"] == repeat and row["score"] is not None]
            per_repeat.append(round(max(values)-min(values), 1) if len(values) == len(judges) else None)
            repeat_distributions.append({
                "repeat": repeat,
                **score_distribution(values if len(values) == len(judges) else []),
            })
        valid = all(value is not None for value in per_repeat)
        category_spreads.append({"group": group["id"], "repeat_spreads": per_repeat,
                                 "median": statistics.median(per_repeat) if valid else None})
        series = [item for item in score_series if item["group"] == group["id"]]
        valid_series = bool(series and all(len(item["scores"]) == repeats
                                           and all(score is not None for score in item["scores"])
                                           for item in series))
        if valid_series:
            all_scores = [score for item in series for score in item["scores"]]
            judge_means = [statistics.mean(item["scores"]) for item in series]
            grand = statistics.mean(all_scores)
            between_sd = statistics.stdev(judge_means) if len(judge_means) > 1 else 0
            within_squared = []
            for item in series:
                mean = statistics.mean(item["scores"])
                within_squared.extend((score - mean) ** 2 for score in item["scores"])
            within_rmse = math.sqrt(sum(within_squared) / max(1, len(all_scores) - len(series)))
            pairwise = [abs(left - right) for index, left in enumerate(judge_means)
                        for right in judge_means[index + 1:]]
            counts = {score: all_scores.count(score) for score in set(all_scores)}
            distribution = score_distribution(all_scores)
            category_diversity.append({
                "group": group["id"],
                "judge_mean_range": round(max(judge_means) - min(judge_means), 2),
                "average_pairwise_judge_mean_gap": round(statistics.mean(pairwise), 2),
                "distinct_integer_scores": len(counts),
                "dominant_integer_fraction": round(max(counts.values()) / len(all_scores), 3),
                "score_counts": distribution["counts"],
                "effective_score_count": distribution["effective_score_count"],
                "maximum_adjacent_pair_fraction": distribution["maximum_adjacent_pair_fraction"],
                "unequal_pair_fraction": distribution["unequal_pair_fraction"],
                "repeat_distributions": repeat_distributions,
                "minimum_repeat_distinct_scores": min(
                    item["distinct_scores"] for item in repeat_distributions
                ),
                "maximum_repeat_dominant_fraction": max(
                    item["dominant_fraction"] for item in repeat_distributions
                ),
                "maximum_repeat_adjacent_pair_fraction": max(
                    item["maximum_adjacent_pair_fraction"] for item in repeat_distributions
                ),
                "minimum_repeat_effective_score_count": min(
                    item["effective_score_count"] for item in repeat_distributions
                ),
                "minimum_repeat_unequal_pair_fraction": min(
                    item["unequal_pair_fraction"] for item in repeat_distributions
                ),
                "between_judge_sd": round(between_sd, 3),
                "within_judge_rmse": round(within_rmse, 3),
                "between_exceeds_within": between_sd > within_rmse,
                "mean": round(grand, 2),
            })
        else:
            category_diversity.append({"group": group["id"], "judge_mean_range": None,
                                       "average_pairwise_judge_mean_gap": None,
                                       "distinct_integer_scores": 0,
                                       "dominant_integer_fraction": None,
                                       "score_counts": {},
                                       "effective_score_count": None,
                                       "maximum_adjacent_pair_fraction": None,
                                       "unequal_pair_fraction": None,
                                       "repeat_distributions": repeat_distributions,
                                       "minimum_repeat_distinct_scores": 0,
                                       "maximum_repeat_dominant_fraction": None,
                                       "maximum_repeat_adjacent_pair_fraction": None,
                                       "minimum_repeat_effective_score_count": None,
                                       "minimum_repeat_unequal_pair_fraction": None,
                                       "between_judge_sd": None,"within_judge_rmse": None,
                                       "between_exceeds_within": False,"mean": None})

    return {
        "score_repeat_series": score_series,
        "maximum_score_repeat_spread": max(valid_spreads, default=None),
        "p90_score_repeat_spread": percentile(valid_spreads, .9),
        "median_score_repeat_spread": statistics.median(valid_spreads) if valid_spreads else None,
        "criterion_level_series": level_series,
        "exact_criterion_level_repeat_fraction": (sum(item["exact"] for item in level_series) / len(level_series)
                                                   if level_series else 0),
        "category_panel_spreads": category_spreads,
        "category_diversity": category_diversity,
        "overall_score_distribution": score_distribution([
            row["score"] for row in rows if row.get("score") is not None
        ]),
    }


def evaluate_gates(summary, metrics, reports, contract):
    target = contract["automated_gates"]["full_agent_synthetic"]
    diversity = metrics["category_diversity"]
    report_errors = [full.judge_report.report_errors(report, core.read_json(full.TEMPLATE_PATH),
                                                     [item["id"] for item in report["matrix"]["judge_columns"]])
                     for report in reports]
    gates = {
        "provider_success": summary["provider_failures"] == target["required_provider_failures"],
        "source_fact_success": summary["source_fact_failures"] == target["required_source_fact_failures"],
        "all_category_rows_present": summary["category_rows"] == target["required_category_rows"]
                                     and summary["scored_categories"] == target["required_category_rows"],
        "all_model_audits_pass": summary["categories_passing_model_audit"] == target["required_category_rows"]
                                 and not summary["audit_flags"] and summary["audit_failures"] == 0,
        "reports_valid": len(reports) == target["required_reports_valid"] and not any(report_errors),
        "maximum_repeat_spread": metrics["maximum_score_repeat_spread"] is not None
                                 and metrics["maximum_score_repeat_spread"] <= target["maximum_within_profile_category_spread"],
        "p90_repeat_spread": metrics["p90_score_repeat_spread"] is not None
                             and metrics["p90_score_repeat_spread"] <= target["maximum_p90_within_profile_category_spread"],
        "median_repeat_spread": metrics["median_score_repeat_spread"] is not None
                                and metrics["median_score_repeat_spread"] <= target["maximum_median_within_profile_category_spread"],
        "criterion_level_repeatability": metrics["exact_criterion_level_repeat_fraction"] >= target["minimum_exact_criterion_level_repeat_fraction"],
        "all_categories_have_practical_separation": bool(diversity and all(
            item["judge_mean_range"] is not None
            and item["judge_mean_range"] >= target["minimum_category_judge_mean_range"]
            and item["average_pairwise_judge_mean_gap"] >= target["minimum_average_pairwise_judge_mean_gap"]
            for item in diversity)),
        "all_category_repeats_use_broad_scale": bool(diversity and all(
            item["minimum_repeat_distinct_scores"] is not None
            and item["minimum_repeat_distinct_scores"] >= target["minimum_distinct_integer_scores_per_repeat"]
            and item["minimum_repeat_effective_score_count"] is not None
            and item["minimum_repeat_effective_score_count"] >= target["minimum_effective_integer_scores_per_repeat"]
            and item["minimum_repeat_unequal_pair_fraction"] is not None
            and item["minimum_repeat_unequal_pair_fraction"] >= target["minimum_unequal_judge_pair_fraction_per_repeat"]
            for item in diversity)),
        "all_category_repeats_avoid_single_score_dominance": bool(diversity and all(
            item["maximum_repeat_dominant_fraction"] is not None
            and item["maximum_repeat_dominant_fraction"] <= target["maximum_dominant_integer_fraction_per_repeat"]
            for item in diversity)),
        "all_category_repeats_avoid_adjacent_pair_collapse": bool(diversity and all(
            item["maximum_repeat_adjacent_pair_fraction"] is not None
            and item["maximum_repeat_adjacent_pair_fraction"] <= target["maximum_adjacent_integer_pair_fraction_per_repeat"]
            for item in diversity)),
        "profile_signal_exceeds_repeat_noise": bool(diversity and all(
            item["between_exceeds_within"] for item in diversity)),
    }
    return {"gates": gates, "passed": all(gates.values()), "report_errors": report_errors}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true")
    mode.add_argument("--replay", type=Path)
    args = parser.parse_args()

    contract = core.read_json(CONTRACT_PATH)
    template = core.read_json(full.TEMPLATE_PATH)
    scoring_config = full.judge_report.load_scoring_config()
    local_checks = full.local_tests(template, scoring_config)
    path, source, content_sha = prepare_source()
    print(f"{local_checks} local full-template checks passed; synthetic deck: {path}", flush=True)
    if not args.live and not args.replay:
        print("Full automated acceptance run prepared; no provider calls.")
        return

    protocol = core.read_json(core.BASELINE / "protocol.json")
    judges = list(protocol["judges"])
    sources = {CASE: source}
    core.MAX_CALLS = 220
    core.PROJECT = "trieval-final-product-acceptance"
    folder = args.replay or ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True, exist_ok=True)
    plan = {
        "model": core.MODEL,
        "case": CASE,
        "judges": judges,
        "repeats": REPEATS,
        "expected_calls": 204,
        "acceptance_contract_version": contract["version"],
        "acceptance_contract_sha256": core.digest(CONTRACT_PATH.read_bytes()),
        "template_sha256": core.digest(full.TEMPLATE_PATH.read_bytes()),
        "judge_scoring_profile_version": scoring_config["version"],
        "judge_scoring_profile_sha256": core.digest(full.judge_report.PROFILE_PATH.read_bytes()),
        "source_text_sha256": content_sha,
        "source_pdf_sha256": source["sha256"],
        "source_path": str(path.relative_to(core.ROOT)),
        "source_sha256": core.digest(Path(__file__).read_bytes()),
        "engine_sha256": core.digest(Path(full.__file__).read_bytes()),
        "human_reference_labels": False,
        "scope": "Full automated synthetic gate only; real-source, human-calibration, production-integration, and owner-acceptance gates remain mandatory."
    }
    saved = None
    if args.replay:
        saved_plan = core.read_json(folder / "plan.json")
        assert plan == saved_plan, "Frozen full acceptance run changed"
        saved = {call["task"]: call for call in core.read_json(folder / "bundle.json")["calls"]}
    else:
        core.save(folder / "plan.json", plan)
    harness = core.Harness(protocol, sources, folder, args.live, saved)
    graph = full.compile_panel(harness, template, judges)
    rows, audits, facts = [], [], {}
    for repeat in range(REPEATS):
        state = graph.invoke({"case": CASE, "repeat": repeat, "rows": []})
        panel = state["rows"]
        rows.extend(panel)
        facts[f"{CASE}/r{repeat}"] = state["facts"]
        if panel:
            with ThreadPoolExecutor(max_workers=core.CONCURRENCY) as executor:
                jobs = [executor.submit(full.audit_category, harness, CASE, repeat, group, panel,
                                        protocol["judges"], scoring_config) for group in template["groups"]]
                audits.extend(job.result() for job in jobs)
        if not args.replay:
            core.save(folder / "partial.json", {"rows": rows, "audits": audits, "facts": facts,
                                                "calls": harness.calls})

    summary = full.summarize(rows, audits, harness.calls, judges, REPEATS)
    summary["source_fact_failures"] = sum(not item["valid"] for item in facts.values())
    metrics = acceptance_metrics(rows, template, judges)
    reports = full.build_reports(rows, template, protocol, scoring_config, sources, judges, [CASE], REPEATS)
    gate_result = evaluate_gates(summary, metrics, reports, contract)
    summary["automated_acceptance"] = gate_result
    summary["final_product_accepted"] = False
    summary["final_product_blockers"] = [
        "real_source_opinion_gate", "production_gates", "owner_output_acceptance"
    ]

    if args.replay:
        assert harness.used == set(saved)
        assert summary == core.read_json(folder / "summary.json")
        for report in reports:
            name = f"judge-owned-report-{CASE}-r{report['input']['repeat']}.json"
            assert report == core.read_json(folder / name)
        print("Full automated acceptance run replayed exactly; no provider calls.")
        return

    core.save(folder / "bundle.json", {"rows": rows, "audits": audits, "facts": facts,
                                       "calls": harness.calls, "complete": True})
    core.save(folder / "metrics.json", metrics)
    core.save(folder / "summary.json", summary)
    full.save_reports(folder, reports)
    full.verify_traces(harness, folder)
    core.save(ROOT / "latest.json", {"run": str(folder.relative_to(core.ROOT))})
    print(json.dumps({
        "automated_acceptance": gate_result,
        "category_rows": summary["category_rows"],
        "provider_failures": summary["provider_failures"],
        "audit_flags": len(summary["audit_flags"]),
        "maximum_score_repeat_spread": metrics["maximum_score_repeat_spread"],
        "p90_score_repeat_spread": metrics["p90_score_repeat_spread"],
        "median_score_repeat_spread": metrics["median_score_repeat_spread"],
        "exact_criterion_level_repeat_fraction": metrics["exact_criterion_level_repeat_fraction"],
        "category_panel_spreads": metrics["category_panel_spreads"],
        "category_diversity": metrics["category_diversity"],
        "estimated_usd": summary["estimated_usd"],
        "final_product_accepted": False,
        "final_product_blockers": summary["final_product_blockers"]
    }, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
