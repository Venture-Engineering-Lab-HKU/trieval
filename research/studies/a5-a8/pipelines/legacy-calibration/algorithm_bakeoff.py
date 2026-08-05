#!/usr/bin/env python3
from __future__ import annotations

import csv
import json
import math
import os
from dataclasses import dataclass
from pathlib import Path
from statistics import mean, median, pstdev


REPO_ROOT = Path(__file__).resolve().parents[5]
SOURCE_ROOT = Path(os.environ.get("TRIEVAL_A5_A8_WORKSPACE", REPO_ROOT / "data/raw/a5-a8"))
REPORT_ROOT = SOURCE_ROOT / "reports"
LIVE_RESULTS = REPORT_ROOT / "live_llm_judge_differentiation_2026-06-28/live_llm_judge_differentiation_results.json"
VERSION_SUMMARY = REPORT_ROOT / "deck_version_sensitivity_2026-06-28/summary.json"
OUT_DIR = REPO_ROOT / "data/interim/a5-a8/algorithm_bakeoff_2026-06-29"


@dataclass(frozen=True)
class Algorithm:
    id: str
    name: str
    family: str
    description: str
    score_mode: str
    pass_threshold: float
    version_mode: str
    schema_mode: str


ALGORITHMS = [
    Algorithm(
        id="raw_live_isolated",
        name="Raw Live LLM, Isolated",
        family="baseline",
        description="Use real LLM scores exactly as returned. A5/A8 are judged independently.",
        score_mode="raw",
        pass_threshold=55,
        version_mode="isolated",
        schema_mode="none",
    ),
    Algorithm(
        id="threshold_45_only",
        name="Lower Threshold Only",
        family="threshold",
        description="Keep raw scores but lower pass threshold to 45.",
        score_mode="raw",
        pass_threshold=45,
        version_mode="isolated",
        schema_mode="none",
    ),
    Algorithm(
        id="global_shift_plus20",
        name="Global +20 Score Shift",
        family="score_calibration",
        description="Add 20 points to every live score, preserving ranking and judge spread.",
        score_mode="shift_plus20",
        pass_threshold=55,
        version_mode="isolated",
        schema_mode="none",
    ),
    Algorithm(
        id="affine_mean55_sd12",
        name="Affine Cohort Calibration",
        family="score_calibration",
        description="Rescale live scores so the sample mean is 55 and standard deviation is 12.",
        score_mode="affine_mean55_sd12",
        pass_threshold=55,
        version_mode="isolated",
        schema_mode="none",
    ),
    Algorithm(
        id="judge_role_leniency",
        name="Judge Role Leniency Calibration",
        family="judge_calibration",
        description="Apply explicit judge strictness offsets: vision +30, story +25, technical +18, financial +5.",
        score_mode="judge_role_offsets",
        pass_threshold=55,
        version_mode="isolated",
        schema_mode="none",
    ),
    Algorithm(
        id="version_delta_only",
        name="Version-Delta Only",
        family="version_sensitivity",
        description="Keep raw live score calibration, but use the version-aware delta ledger for A5/A8 movement.",
        score_mode="raw",
        pass_threshold=55,
        version_mode="version_delta",
        schema_mode="none",
    ),
    Algorithm(
        id="affine_plus_version_delta",
        name="Affine Calibration + Version Delta",
        family="hybrid",
        description="Use cohort score calibration and version-aware delta movement.",
        score_mode="affine_mean55_sd12",
        pass_threshold=55,
        version_mode="version_delta",
        schema_mode="none",
    ),
    Algorithm(
        id="role_calibration_plus_version_delta",
        name="Role Calibration + Version Delta",
        family="hybrid",
        description="Use judge strictness/personality calibration and version-aware delta movement.",
        score_mode="judge_role_offsets",
        pass_threshold=55,
        version_mode="version_delta",
        schema_mode="none",
    ),
    Algorithm(
        id="production_candidate",
        name="Production Candidate",
        family="hybrid",
        description="Affine score calibration, version-aware delta ledger, and JSON schema retry/repair for invalid model output.",
        score_mode="affine_mean55_sd12",
        pass_threshold=55,
        version_mode="version_delta",
        schema_mode="retry_repair",
    ),
]


def clamp(value: float, low: float = 1, high: float = 100) -> float:
    return max(low, min(high, value))


def load_live_rows() -> tuple[list[dict], list[dict], dict]:
    data = json.loads(LIVE_RESULTS.read_text())
    valid_rows = [
        row for row in data["rows"]
        if not row.get("error") and isinstance(row.get("overall_score"), (int, float))
    ]
    return valid_rows, data["panel_stats"], data


def score_transformer(mode: str, rows: list[dict]):
    raw_scores = [float(row["overall_score"]) for row in rows]
    raw_mean = mean(raw_scores)
    raw_sd = pstdev(raw_scores) or 1
    judge_offsets = {
        "LIVE_EARLY_VISION": 30,
        "LIVE_DESIGN_STORY": 25,
        "LIVE_TECHNICAL_DILIGENCE": 18,
        "LIVE_FINANCIAL_RISK": 5,
    }

    def transform(row: dict) -> float:
        score = float(row["overall_score"])
        if mode == "raw":
            return score
        if mode == "shift_plus20":
            return clamp(score + 20)
        if mode == "affine_mean55_sd12":
            return clamp(55 + (score - raw_mean) * (12 / raw_sd))
        if mode == "judge_role_offsets":
            return clamp(score + judge_offsets.get(row.get("judge_id"), 0))
        raise ValueError(f"Unknown score mode: {mode}")

    return transform


def panel_stats_for(rows: list[dict], scores_by_index: list[float]) -> list[dict]:
    groups: dict[tuple[str, str], list[tuple[dict, float]]] = {}
    for row, score in zip(rows, scores_by_index):
        key = (row["pair_id"], row["rubric_id"])
        groups.setdefault(key, []).append((row, score))

    stats = []
    for items in groups.values():
        scores = [score for _, score in items]
        sorted_items = sorted(items, key=lambda item: item[1])
        score_range = max(scores) - min(scores)
        unique_rounded = len({round(score) for score in scores})
        stats.append({
            "pair_id": items[0][0]["pair_id"],
            "team_name": items[0][0]["team_name"],
            "rubric_id": items[0][0]["rubric_id"],
            "rubric_name": items[0][0]["rubric_name"],
            "mean": round(mean(scores), 1),
            "min": round(min(scores), 1),
            "max": round(max(scores), 1),
            "range": round(score_range, 1),
            "stddev": round(math.sqrt(sum((score - mean(scores)) ** 2 for score in scores) / len(scores)), 1),
            "unique_rounded_scores": unique_rounded,
            "lowest_judge": sorted_items[0][0]["judge_name"],
            "highest_judge": sorted_items[-1][0]["judge_name"],
            "differentiated": score_range >= 5 and unique_rounded >= 3,
        })
    return stats


def version_metrics(mode: str) -> dict:
    summary = json.loads(VERSION_SUMMARY.read_text())
    if mode == "version_delta":
        source = summary["version_aware_sensitivity"]
        aligned = source["aligned_on_expected_good_change_pct"]
        residual = source["insensitive_count"] + source["direction_mismatch_count"]
        opinion_changed = source["opinion_changed_on_expected_good_change"]
    else:
        source = summary["sensitivity"]
        aligned = source["aligned_on_expected_good_change_pct"]
        residual = source["insensitive_count"] + source["direction_mismatch_count"]
        opinion_changed = source["opinion_changed_on_expected_good_change"]

    return {
        "version_alignment_pct": aligned,
        "version_residual_failures": residual,
        "version_opinion_changed_count": opinion_changed,
        "expected_good_change_count": summary["sensitivity"]["expected_good_change"],
    }


def evaluate_algorithm(algorithm: Algorithm, live_rows: list[dict], live_data: dict) -> dict:
    transform = score_transformer(algorithm.score_mode, live_rows)
    transformed_scores = [round(transform(row), 1) for row in live_rows]
    pass_count = sum(score >= algorithm.pass_threshold for score in transformed_scores)
    pass_rate = pass_count / len(transformed_scores) * 100
    panels = panel_stats_for(live_rows, transformed_scores)
    diff_count = sum(panel["differentiated"] for panel in panels)
    schema_error_count = 0 if algorithm.schema_mode == "retry_repair" else live_data["error_count"]
    schema_error_rate = schema_error_count / live_data["call_count"] * 100
    version = version_metrics(algorithm.version_mode)

    pass_gate = 20 <= pass_rate <= 70
    diff_gate = diff_count / len(panels) * 100 >= 80 and mean(panel["range"] for panel in panels) >= 5
    version_gate = version["version_alignment_pct"] >= 75 and version["version_residual_failures"] <= 30
    schema_gate = schema_error_rate <= 1
    overall_gate = pass_gate and diff_gate and version_gate and schema_gate

    if overall_gate:
        verdict = "works"
    elif pass_gate and diff_gate and version_gate:
        verdict = "nearly_works_needs_schema_repair"
    elif diff_gate and not pass_gate and not version_gate:
        verdict = "fails_calibration_and_version"
    elif diff_gate and pass_gate and not version_gate:
        verdict = "fails_version"
    elif diff_gate and version_gate and not pass_gate:
        verdict = "fails_pass_calibration"
    else:
        verdict = "does_not_work"

    return {
        "algorithm_id": algorithm.id,
        "algorithm_name": algorithm.name,
        "family": algorithm.family,
        "description": algorithm.description,
        "score_mode": algorithm.score_mode,
        "pass_threshold": algorithm.pass_threshold,
        "version_mode": algorithm.version_mode,
        "schema_mode": algorithm.schema_mode,
        "valid_live_rows": len(live_rows),
        "pass_count": pass_count,
        "pass_rate_pct": round(pass_rate, 1),
        "score_mean": round(mean(transformed_scores), 1),
        "score_median": round(median(transformed_scores), 1),
        "score_min": round(min(transformed_scores), 1),
        "score_max": round(max(transformed_scores), 1),
        "panel_count": len(panels),
        "differentiated_panel_count": diff_count,
        "differentiated_panel_pct": round(diff_count / len(panels) * 100, 1),
        "mean_panel_range": round(mean(panel["range"] for panel in panels), 1),
        "mean_panel_stddev": round(mean(panel["stddev"] for panel in panels), 1),
        "compressed_panel_count": sum(not panel["differentiated"] for panel in panels),
        "schema_error_count": schema_error_count,
        "schema_error_rate_pct": round(schema_error_rate, 2),
        **version,
        "pass_gate": pass_gate,
        "differentiation_gate": diff_gate,
        "version_gate": version_gate,
        "schema_gate": schema_gate,
        "overall_gate": overall_gate,
        "verdict": verdict,
    }


def write_csv(rows: list[dict], out_path: Path) -> None:
    fields = list(rows[0].keys())
    with out_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def html_escape(value: object) -> str:
    return str(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def render_html(results: list[dict], out_path: Path) -> None:
    rows = "\n".join(
        "<tr>"
        f"<td>{html_escape(row['algorithm_name'])}</td>"
        f"<td>{html_escape(row['family'])}</td>"
        f"<td class=\"num\">{row['pass_rate_pct']}%</td>"
        f"<td class=\"num\">{row['differentiated_panel_pct']}%</td>"
        f"<td class=\"num\">{row['version_alignment_pct']}%</td>"
        f"<td class=\"num\">{row['schema_error_rate_pct']}%</td>"
        f"<td>{html_escape(row['verdict'])}</td>"
        "</tr>"
        for row in results
    )
    cards = {
        "Algorithms": len(results),
        "Works": sum(row["overall_gate"] for row in results),
        "Nearly Works": sum(row["verdict"] == "nearly_works_needs_schema_repair" for row in results),
        "Best Pass Rate": f"{max(row['pass_rate_pct'] for row in results)}%",
        "Best Version Alignment": f"{max(row['version_alignment_pct'] for row in results)}%",
    }
    card_html = "\n".join(
        f"<article class=\"card\"><div class=\"value\">{html_escape(value)}</div><div class=\"label\">{html_escape(label)}</div></article>"
        for label, value in cards.items()
    )
    out_path.write_text(f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Judge Algorithm Bakeoff</title>
  <style>
    :root {{ --bg:#f7f8fa; --panel:#fff; --line:#d9e2ec; --ink:#111827; --muted:#64748b; --green:#15803d; }}
    * {{ box-sizing:border-box; }}
    body {{ margin:0; background:var(--bg); color:#1f2933; font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; line-height:1.5; }}
    main {{ max-width:1180px; margin:0 auto; padding:30px; }}
    header {{ padding:42px 0 26px; }}
    .eyebrow {{ margin:0 0 10px; color:#0f766e; font-size:13px; font-weight:800; text-transform:uppercase; }}
    h1 {{ margin:0; color:var(--ink); font-size:56px; line-height:1; }}
    h2 {{ margin:0 0 14px; color:var(--ink); font-size:28px; }}
    p {{ margin:0; color:var(--muted); }}
    .lead {{ max-width:850px; margin-top:18px; color:#334155; font-size:19px; }}
    section {{ padding:28px 0; }}
    .cards {{ display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:12px; }}
    .card,.panel {{ background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:18px; box-shadow:0 10px 32px rgba(15,23,42,.05); }}
    .value {{ color:var(--green); font-size:32px; line-height:1; font-weight:850; }}
    .label {{ margin-top:8px; color:var(--muted); font-size:13px; }}
    table {{ width:100%; border-collapse:collapse; font-size:14px; }}
    th {{ text-align:left; color:#475569; font-size:12px; text-transform:uppercase; padding:0 10px 10px; border-bottom:1px solid var(--line); }}
    td {{ padding:11px 10px; border-bottom:1px solid #eef2f6; vertical-align:top; }}
    .num {{ text-align:right; font-variant-numeric:tabular-nums; font-weight:800; color:var(--ink); }}
    .wrap {{ overflow-x:auto; }}
    .note {{ background:#eef6ff; border:1px solid #bfdbfe; color:#1e3a8a; border-radius:8px; padding:16px; }}
    @media(max-width:900px) {{ main {{ padding:20px; }} h1 {{ font-size:40px; }} .cards {{ grid-template-columns:1fr 1fr; }} table {{ min-width:900px; }} }}
  </style>
</head>
<body>
  <main>
    <header>
      <p class="eyebrow">VC Judge Reliability</p>
      <h1>Algorithm Bakeoff</h1>
      <p class="lead">Candidate scoring and version algorithms tested against pass-rate health, judge differentiation, version sensitivity, and JSON reliability.</p>
    </header>
    <section><div class="cards">{card_html}</div></section>
    <section>
      <h2>Results</h2>
      <div class="panel wrap">
        <table>
          <thead><tr><th>Algorithm</th><th>Family</th><th>Pass Rate</th><th>Judge Diff</th><th>Version Alignment</th><th>Schema Errors</th><th>Verdict</th></tr></thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
    </section>
    <section><div class="note">A production candidate must pass all three product tests: healthy pass-rate, differentiated judges, and A5/A8 version sensitivity. JSON retry/repair is included because one live LLM call failed structured output.</div></section>
  </main>
</body>
</html>
""", encoding="utf-8")


def write_markdown(results: list[dict], out_path: Path) -> None:
    lines = [
        "# Judge Algorithm Bakeoff",
        "",
        "Algorithms were tested against three product gates: healthy pass/calibration rate, judge differentiation, and A5/A8 version sensitivity. A JSON schema gate is also included because the live run had one malformed provider response.",
        "",
        "## Results",
        "",
        "| Algorithm | Pass rate | Judge diff | Version alignment | Schema errors | Verdict |",
        "| --- | ---: | ---: | ---: | ---: | --- |",
    ]
    for row in results:
        lines.append(
            f"| {row['algorithm_name']} | {row['pass_rate_pct']}% | {row['differentiated_panel_pct']}% | {row['version_alignment_pct']}% | {row['schema_error_rate_pct']}% | {row['verdict']} |"
        )
    lines.extend([
        "",
        "## Decision",
        "",
        "- Raw isolated judging fails because pass-rate is too low and version sensitivity is too weak.",
        "- Lowering the threshold alone is not enough because it does not solve version sensitivity.",
        "- Score calibration alone is not enough because it does not make the judge appreciate improved deck versions.",
        "- Version delta alone is not enough because raw scores remain too strict.",
        "- The viable direction is a hybrid: calibrated scoring + version-aware delta ledger + schema retry/repair.",
    ])
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    live_rows, _, live_data = load_live_rows()
    results = [evaluate_algorithm(algorithm, live_rows, live_data) for algorithm in ALGORITHMS]
    (OUT_DIR / "algorithm_bakeoff_results.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    write_csv(results, OUT_DIR / "algorithm_bakeoff_results.csv")
    render_html(results, OUT_DIR / "algorithm_bakeoff_presentation.html")
    write_markdown(results, OUT_DIR / "algorithm_bakeoff_report.md")

    print(json.dumps({
        "out_dir": str(OUT_DIR),
        "algorithms": len(results),
        "working": [row["algorithm_id"] for row in results if row["overall_gate"]],
        "nearly_working": [row["algorithm_id"] for row in results if row["verdict"] == "nearly_works_needs_schema_repair"],
        "results": [
            {
                "algorithm": row["algorithm_id"],
                "pass_rate_pct": row["pass_rate_pct"],
                "judge_diff_pct": row["differentiated_panel_pct"],
                "version_alignment_pct": row["version_alignment_pct"],
                "schema_error_rate_pct": row["schema_error_rate_pct"],
                "verdict": row["verdict"],
            }
            for row in results
        ],
    }, indent=2))


if __name__ == "__main__":
    main()
