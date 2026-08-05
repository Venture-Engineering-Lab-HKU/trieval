#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import html
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from statistics import mean

from openpyxl import load_workbook


REPO_ROOT = Path(__file__).resolve().parents[5]
SOURCE_ROOT = Path(os.environ.get("TRIEVAL_A5_A8_WORKSPACE", REPO_ROOT / "data/raw/a5-a8"))
WORKBOOK_PATH = SOURCE_ROOT / "Pitch_deck_159_emotion_narrative_clean_submission.xlsx"
DEFAULT_OUT_DIR = REPO_ROOT / "data/interim/a5-a8/four_rubric_pitch_results"

SAMPLE_PAIR_IDS = [
    "C3-035",
    "C3-027",
    "Cohort_1_12",
    "C4_040",
    "C4_034",
    "C4_013",
    "C2-07",
]


@dataclass(frozen=True)
class Criterion:
    id: str
    label: str
    weight: float
    patterns: tuple[str, ...]
    wants_numbers: bool = False


@dataclass(frozen=True)
class Rubric:
    id: str
    name: str
    purpose: str
    criteria: tuple[Criterion, ...]


RUBRICS = (
    Rubric(
        id="investor_readiness",
        name="Investor Readiness",
        purpose="Would an investor understand the opportunity, proof, business model, team, and ask?",
        criteria=(
            Criterion("market_scale", "Market scale", 0.18, (r"\bmarket\b", r"\btam\b", r"\bsam\b", r"\bsom\b", r"\bcagr\b", r"\bsegment\b", r"\bindustry\b", r"\bbeachhead\b", r"\b(billion|million)\b"), True),
            Criterion("traction_validation", "Traction / validation", 0.24, (r"\btraction\b", r"\brevenue\b", r"\bpilot\b", r"\bcustomers?\b", r"\busers?\b", r"\bpaid\b", r"\bloi\b", r"\bmou\b", r"\bpartnership\b", r"\bsigned\b", r"\bretention\b", r"\bgrowth\b", r"\barr\b", r"\bmrr\b"), True),
            Criterion("business_model", "Business model", 0.18, (r"\bbusiness model\b", r"\bpricing\b", r"\bsubscription\b", r"\bsaas\b", r"\brevenue model\b", r"\btake rate\b", r"\bgross margin\b", r"\blicen[cs]e\b", r"\bcommission\b"), True),
            Criterion("team_execution", "Team execution", 0.16, (r"\bteam\b", r"\bfounder\b", r"\bco[- ]?founder\b", r"\bceo\b", r"\bcto\b", r"\badvisor\b", r"\bexperience\b", r"\bpreviously\b", r"\bbuilt\b", r"\bled\b")),
            Criterion("fundraising_ask", "Fundraising ask", 0.14, (r"\brais(e|ing)\b", r"\bround\b", r"\bask\b", r"\binvestment\b", r"\buse of funds\b", r"\bseed\b", r"\bpre[- ]?seed\b", r"\brunway\b", r"\bmilestone\b"), True),
            Criterion("moat_competition", "Moat / competition", 0.10, (r"\bcompetit(or|ion|ive)\b", r"\balternative\b", r"\bmoat\b", r"\bdifferentiat", r"\bdefensib", r"\badvantage\b", r"\bpatent\b", r"\bproprietary\b")),
        ),
    ),
    Rubric(
        id="evidence_traction",
        name="Evidence & Traction",
        purpose="Does the deck prove demand with metrics, customers, pilots, revenue, or repeatable validation?",
        criteria=(
            Criterion("quant_metrics", "Quantified metrics", 0.22, (r"\$[0-9]", r"\b[0-9]+(?:\.[0-9]+)?\s*%", r"\b[0-9]+\s*(customers|users|pilots|partners|contracts|schools|clinics|stores)\b", r"\barr\b", r"\bmrr\b", r"\bcac\b", r"\bltv\b"), True),
            Criterion("customer_validation", "Customer validation", 0.24, (r"\bcustomers?\b", r"\busers?\b", r"\bpilot\b", r"\bloi\b", r"\bmou\b", r"\bwaitlist\b", r"\binterviews?\b", r"\bfeedback\b", r"\bcase stud", r"\btestimonial\b"), True),
            Criterion("commercial_proof", "Commercial proof", 0.20, (r"\brevenue\b", r"\bpaid\b", r"\bcontract\b", r"\bsales\b", r"\bsubscription\b", r"\bpricing\b", r"\bmargin\b", r"\bunit economics\b", r"\bpaying\b"), True),
            Criterion("experiment_proof", "Experiment proof", 0.18, (r"\bexperiment\b", r"\bprototype\b", r"\bmvp\b", r"\btested\b", r"\bvalidation\b", r"\btrial\b", r"\bconversion\b", r"\bretention\b", r"\bcohort\b"), True),
            Criterion("repeatability", "Repeatability", 0.16, (r"\bgo[- ]?to[- ]?market\b", r"\bgtm\b", r"\bchannel\b", r"\bdistribution\b", r"\bpartnership\b", r"\bsales process\b", r"\bpipeline\b", r"\bscal", r"\brepeatable\b")),
        ),
    ),
    Rubric(
        id="narrative_emotion",
        name="Narrative & Emotion",
        purpose="Does the deck make the problem emotionally legible while still sounding confident and clear?",
        criteria=(
            Criterion("pain_urgency", "Pain and urgency", 0.22, (r"\bpain\b", r"\bproblem\b", r"\bchallenge\b", r"\burgent\b", r"\bfriction\b", r"\bmanual\b", r"\binefficient\b", r"\bwaste\b", r"\bdelay\b", r"\bcostly\b")),
            Criterion("customer_empathy", "Customer empathy", 0.18, (r"\bcustomer\b", r"\buser\b", r"\bpatient\b", r"\bteacher\b", r"\bstudent\b", r"\bworker\b", r"\bfarmer\b", r"\bparent\b", r"\bfounder\b", r"\bpersona\b")),
            Criterion("story_flow", "Story flow", 0.20, (r"\bproblem\b", r"\bsolution\b", r"\bwhy now\b", r"\bmarket\b", r"\btraction\b", r"\bteam\b", r"\bask\b", r"\broadmap\b", r"\bmilestone\b")),
            Criterion("confidence", "Investor confidence", 0.20, (r"\bproven\b", r"\bvalidated\b", r"\btraction\b", r"\bgrowth\b", r"\bopportunity\b", r"\bready\b", r"\bpartnership\b", r"\brevenue\b", r"\bleading\b", r"\btrusted\b"), True),
            Criterion("clarity", "Clarity", 0.20, (r"\bwe help\b", r"\bour solution\b", r"\bplatform\b", r"\bproduct\b", r"\bfor\b", r"\bby\b", r"\bthrough\b", r"\benables\b", r"\bautomates\b", r"\breduces\b")),
        ),
    ),
    Rubric(
        id="risk_execution",
        name="Risk & Execution",
        purpose="Does the team show how it will execute, reduce risk, and defend the business?",
        criteria=(
            Criterion("gtm", "Go-to-market", 0.24, (r"\bgo[- ]?to[- ]?market\b", r"\bgtm\b", r"\bsales\b", r"\bchannel\b", r"\bdistribution\b", r"\bacquisition\b", r"\bmarketing\b", r"\bpartnership\b", r"\blaunch\b")),
            Criterion("milestones", "Milestones", 0.18, (r"\bmilestone\b", r"\broadmap\b", r"\btimeline\b", r"\bnext\b", r"\bphase\b", r"\btarget\b", r"\bplan\b", r"\buse of funds\b", r"\brunway\b"), True),
            Criterion("feasibility", "Operational feasibility", 0.18, (r"\bprototype\b", r"\bmvp\b", r"\btechnology\b", r"\bmanufactur", r"\bsupply\b", r"\bdeploy\b", r"\bintegrat", r"\bclinical\b", r"\bregulatory\b")),
            Criterion("risk_mitigation", "Risk mitigation", 0.22, (r"\brisk\b", r"\bmitigat", r"\bprivacy\b", r"\bsecurity\b", r"\bcompliance\b", r"\bcertification\b", r"\bregulation\b", r"\bip\b", r"\bpatent\b", r"\bclinical\b")),
            Criterion("defensibility", "Defensibility", 0.18, (r"\bmoat\b", r"\bcompetit", r"\bdifferentiat", r"\badvantage\b", r"\bdata\b", r"\bnetwork effect\b", r"\bproprietary\b", r"\bpatent\b", r"\bexclusive\b")),
        ),
    ),
)


def clean_text(value: object) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value).replace("\u00a0", " ")).strip()


def join_parts(row: dict[str, object], prefix: str) -> str:
    cols = [f"{prefix}_raw_text_part_1", f"{prefix}_raw_text_part_2", f"{prefix}_raw_text_part_3"]
    return " ".join(clean_text(row.get(col)) for col in cols if clean_text(row.get(col))).strip()


def split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+", text)
    return [clean_text(part) for part in parts if len(clean_text(part)) >= 25]


def numeric_strength(text: str) -> float:
    score = 0.0
    score += min(1.0, len(re.findall(r"\$[0-9]", text)) * 0.25)
    score += min(1.0, len(re.findall(r"\b[0-9]+(?:\.[0-9]+)?\s*%", text)) * 0.25)
    score += min(1.0, len(re.findall(r"\b[0-9]+\s*(customers|users|pilots|partners|contracts|schools|clinics|stores|months|years)\b", text, re.I)) * 0.25)
    score += min(0.6, len(re.findall(r"\b(arr|mrr|cac|ltv|tam|sam|som)\b", text, re.I)) * 0.15)
    return min(1.4, score)


def criterion_score(text: str, criterion: Criterion) -> tuple[float, list[str], int]:
    lower_text = text.lower()
    distinct_hits = 0
    total_hits = 0
    for pattern in criterion.patterns:
        matches = re.findall(pattern, lower_text, re.I)
        if matches:
            distinct_hits += 1
            total_hits += len(matches)

    pattern_base = 5.0 * distinct_hits / max(4, min(len(criterion.patterns), 8))
    density_bonus = min(1.1, total_hits * 0.07)
    number_bonus = numeric_strength(text) if criterion.wants_numbers else 0.0
    score = max(0.0, min(5.0, pattern_base + density_bonus + number_bonus))

    snippets: list[str] = []
    compiled = [re.compile(pattern, re.I) for pattern in criterion.patterns]
    for sentence in split_sentences(text):
        if any(pattern.search(sentence) for pattern in compiled):
            snippets.append(sentence[:220])
        if len(snippets) >= 2:
            break

    return round(score, 2), snippets, total_hits


def grade(score: float) -> str:
    if score >= 80:
        return "strong"
    if score >= 65:
        return "good"
    if score >= 50:
        return "mixed"
    if score >= 35:
        return "weak"
    return "thin"


def verdict(delta: float) -> str:
    if delta >= 10:
        return "major improvement"
    if delta >= 5:
        return "clear improvement"
    if delta >= 2:
        return "small improvement"
    if delta <= -5:
        return "regression"
    if delta <= -2:
        return "slight regression"
    return "flat"


def evaluate_rubric(text: str, rubric: Rubric) -> dict[str, object]:
    criteria_results = []
    weighted = 0.0
    all_snippets: list[str] = []
    total_hits = 0

    for criterion in rubric.criteria:
        score_0_5, snippets, hits = criterion_score(text, criterion)
        weighted += (score_0_5 / 5.0) * criterion.weight * 100.0
        total_hits += hits
        all_snippets.extend(snippets)
        criteria_results.append(
            {
                "id": criterion.id,
                "label": criterion.label,
                "weight": criterion.weight,
                "score_0_5": score_0_5,
                "hits": hits,
                "snippets": snippets,
            }
        )

    score = round(weighted, 1)
    return {
        "score": score,
        "grade": grade(score),
        "criteria": criteria_results,
        "top_snippets": all_snippets[:3],
        "total_hits": total_hits,
    }


def load_pairs() -> list[dict[str, object]]:
    wb = load_workbook(WORKBOOK_PATH, read_only=True, data_only=True)
    ws = wb["Final_159"]
    rows = ws.iter_rows(values_only=True)
    headers = [clean_text(value) for value in next(rows)]
    return [dict(zip(headers, row)) for row in rows]


def build_results(sample_pair_ids: list[str]) -> dict[str, object]:
    pairs = load_pairs()
    pair_by_id = {clean_text(row["pair_id"]): row for row in pairs}
    missing = [pair_id for pair_id in sample_pair_ids if pair_id not in pair_by_id]
    if missing:
        raise SystemExit(f"Missing sample pair ids: {missing}")

    pitch_results = []
    result_rows = []

    for pair_id in sample_pair_ids:
        row = pair_by_id[pair_id]
        a5_text = join_parts(row, "A5")
        a8_text = join_parts(row, "A8")
        pitch = {
            "pair_id": pair_id,
            "cohort": clean_text(row.get("cohort")),
            "team_name": clean_text(row.get("team_name")),
            "a5_narrative": clean_text(row.get("A5_narrative_style")),
            "a8_narrative": clean_text(row.get("A8_narrative_style")),
            "a5_tone": clean_text(row.get("A5_emotional_tone")),
            "a8_tone": clean_text(row.get("A8_emotional_tone")),
            "rubrics": [],
        }

        for rubric in RUBRICS:
            a5_eval = evaluate_rubric(a5_text, rubric)
            a8_eval = evaluate_rubric(a8_text, rubric)
            delta = round(float(a8_eval["score"]) - float(a5_eval["score"]), 1)
            rubric_result = {
                "rubric_id": rubric.id,
                "rubric_name": rubric.name,
                "purpose": rubric.purpose,
                "a5_score": a5_eval["score"],
                "a8_score": a8_eval["score"],
                "delta": delta,
                "a5_grade": a5_eval["grade"],
                "a8_grade": a8_eval["grade"],
                "verdict": verdict(delta),
                "a5_top_snippets": a5_eval["top_snippets"],
                "a8_top_snippets": a8_eval["top_snippets"],
                "criteria": {
                    "a5": a5_eval["criteria"],
                    "a8": a8_eval["criteria"],
                },
            }
            pitch["rubrics"].append(rubric_result)
            result_rows.append(
                {
                    "pair_id": pair_id,
                    "team_name": pitch["team_name"],
                    "a5_narrative": pitch["a5_narrative"],
                    "a8_narrative": pitch["a8_narrative"],
                    "rubric_id": rubric.id,
                    "rubric_name": rubric.name,
                    "a5_score": a5_eval["score"],
                    "a8_score": a8_eval["score"],
                    "delta": delta,
                    "a5_grade": a5_eval["grade"],
                    "a8_grade": a8_eval["grade"],
                    "verdict": verdict(delta),
                }
            )

        pitch_results.append(pitch)

    by_rubric = []
    for rubric in RUBRICS:
        rows = [row for row in result_rows if row["rubric_id"] == rubric.id]
        by_rubric.append(
            {
                "rubric_id": rubric.id,
                "rubric_name": rubric.name,
                "mean_a5_score": round(mean(float(row["a5_score"]) for row in rows), 1),
                "mean_a8_score": round(mean(float(row["a8_score"]) for row in rows), 1),
                "mean_delta": round(mean(float(row["delta"]) for row in rows), 1),
                "improved_count": sum(float(row["delta"]) >= 2 for row in rows),
                "flat_count": sum(-2 < float(row["delta"]) < 2 for row in rows),
                "regressed_count": sum(float(row["delta"]) <= -2 for row in rows),
            }
        )

    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "source_workbook": str(WORKBOOK_PATH),
        "sample_pair_ids": sample_pair_ids,
        "pitch_count": len(sample_pair_ids),
        "rubrics": [
            {
                "id": rubric.id,
                "name": rubric.name,
                "purpose": rubric.purpose,
                "criteria": [
                    {"id": criterion.id, "label": criterion.label, "weight": criterion.weight}
                    for criterion in rubric.criteria
                ],
            }
            for rubric in RUBRICS
        ],
        "summary_by_rubric": by_rubric,
        "rows": result_rows,
        "pitches": pitch_results,
    }


def write_csv(rows: list[dict[str, object]], out_path: Path) -> None:
    fields = [
        "pair_id",
        "team_name",
        "a5_narrative",
        "a8_narrative",
        "rubric_id",
        "rubric_name",
        "a5_score",
        "a8_score",
        "delta",
        "a5_grade",
        "a8_grade",
        "verdict",
    ]
    with out_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def render_matrix(rows: list[dict[str, object]]) -> str:
    table_rows = []
    for row in rows:
        delta = float(row["delta"])
        cls = "pos" if delta >= 2 else "neg" if delta <= -2 else "flat"
        table_rows.append(
            "<tr>"
            f"<td>{html.escape(str(row['pair_id']))}</td>"
            f"<td>{html.escape(str(row['team_name']))}</td>"
            f"<td>{html.escape(str(row['rubric_name']))}</td>"
            f"<td class=\"num\">{row['a5_score']}</td>"
            f"<td class=\"num\">{row['a8_score']}</td>"
            f"<td class=\"num {cls}\">{row['delta']}</td>"
            f"<td>{html.escape(str(row['verdict']))}</td>"
            "</tr>"
        )
    return "\n".join(table_rows)


def render_summary(summary_rows: list[dict[str, object]]) -> str:
    cards = []
    for row in summary_rows:
        cards.append(
            "<article class=\"card\">"
            f"<h3>{html.escape(row['rubric_name'])}</h3>"
            f"<div class=\"score\">+{row['mean_delta']}</div>"
            f"<p>Mean A5 {row['mean_a5_score']} -> mean A8 {row['mean_a8_score']}</p>"
            f"<p>{row['improved_count']} improved, {row['flat_count']} flat, {row['regressed_count']} regressed across the sample.</p>"
            "</article>"
        )
    return "\n".join(cards)


def render_pitch_sections(pitches: list[dict[str, object]]) -> str:
    sections = []
    for pitch in pitches:
        rubric_rows = []
        for result in pitch["rubrics"]:
            delta = float(result["delta"])
            cls = "pos" if delta >= 2 else "neg" if delta <= -2 else "flat"
            rubric_rows.append(
                "<tr>"
                f"<td>{html.escape(result['rubric_name'])}</td>"
                f"<td class=\"num\">{result['a5_score']}</td>"
                f"<td class=\"num\">{result['a8_score']}</td>"
                f"<td class=\"num {cls}\">{result['delta']}</td>"
                f"<td>{html.escape(result['verdict'])}</td>"
                "</tr>"
            )
        sections.append(
            "<section class=\"pitch\">"
            f"<h3>{html.escape(pitch['pair_id'])} - {html.escape(pitch['team_name'])}</h3>"
            f"<p>{html.escape(pitch['a5_narrative'])} -> {html.escape(pitch['a8_narrative'])}</p>"
            "<table><thead><tr><th>Rubric</th><th>A5</th><th>A8</th><th>Delta</th><th>Verdict</th></tr></thead>"
            f"<tbody>{''.join(rubric_rows)}</tbody></table>"
            "</section>"
        )
    return "\n".join(sections)


def write_markdown(results: dict[str, object], out_path: Path) -> None:
    lines = [
        "# Four-Rubric Pitch Results",
        "",
        f"Generated: {results['generated_at']}",
        "",
        "This deterministic proxy evaluates the same before/after deck pair under four different rubrics: Investor Readiness, Evidence & Traction, Narrative & Emotion, and Risk & Execution.",
        "",
        "## Summary By Rubric",
        "",
        "| Rubric | Mean A5 | Mean A8 | Mean delta | Improved | Flat | Regressed |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for row in results["summary_by_rubric"]:
        lines.append(
            f"| {row['rubric_name']} | {row['mean_a5_score']} | {row['mean_a8_score']} | {row['mean_delta']} | {row['improved_count']} | {row['flat_count']} | {row['regressed_count']} |"
        )
    lines.extend(["", "## Pair/Rubric Matrix", ""])
    lines.append("| Pair | Team | Rubric | A5 | A8 | Delta | Verdict |")
    lines.append("| --- | --- | --- | ---: | ---: | ---: | --- |")
    for row in results["rows"]:
        lines.append(
            f"| {row['pair_id']} | {row['team_name']} | {row['rubric_name']} | {row['a5_score']} | {row['a8_score']} | {row['delta']} | {row['verdict']} |"
        )
    lines.extend(
        [
            "",
            "## Interpretation",
            "",
            "- The rubrics should move differently because they are looking for different evidence. A deck can improve in narrative but remain weak on risk execution, or improve investor readiness without enough quantified traction.",
            "- These results are a deterministic architecture proxy. They are useful for proving sensitivity behavior and choosing benchmark cases, not for replacing a production LLM judge.",
            "- The next production test should run the same 5+ pitch sample through real judge prompts and compare whether each rubric gives a distinct, defensible opinion.",
        ]
    )
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_html(results: dict[str, object], out_path: Path) -> None:
    body = f"""<!doctype html>
<html lang=\"en\">
<head>
  <meta charset=\"utf-8\">
  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">
  <title>Four-Rubric Pitch Results</title>
  <style>
    :root {{
      --bg:#f7f8fa; --panel:#fff; --text:#1f2933; --muted:#64748b; --line:#d9e2ec;
      --green:#15803d; --amber:#b45309; --red:#b91c1c; --blue:#2563eb; --ink:#111827;
    }}
    * {{ box-sizing:border-box; }}
    body {{ margin:0; background:var(--bg); color:var(--text); font-family:Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif; line-height:1.5; }}
    main {{ max-width:1180px; margin:0 auto; padding:30px; }}
    header {{ padding:42px 0 26px; }}
    .eyebrow {{ margin:0 0 10px; color:#0f766e; font-size:13px; font-weight:800; text-transform:uppercase; }}
    h1 {{ margin:0; color:var(--ink); font-size:58px; line-height:1; letter-spacing:0; }}
    h2 {{ margin:0 0 14px; color:var(--ink); font-size:28px; }}
    h3 {{ margin:0 0 8px; color:var(--ink); font-size:18px; }}
    p {{ margin:0; color:var(--muted); }}
    .lead {{ max-width:820px; margin-top:18px; color:#334155; font-size:19px; }}
    section {{ padding:28px 0; }}
    .cards {{ display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px; }}
    .card, .panel, .pitch {{ background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:18px; box-shadow:0 10px 32px rgba(15,23,42,.05); }}
    .score {{ margin:12px 0 6px; color:var(--green); font-size:38px; line-height:1; font-weight:850; }}
    .matrix-wrap {{ overflow-x:auto; }}
    table {{ width:100%; border-collapse:collapse; font-size:14px; }}
    th {{ text-align:left; padding:0 10px 10px; border-bottom:1px solid var(--line); color:#475569; font-size:12px; text-transform:uppercase; }}
    td {{ padding:11px 10px; border-bottom:1px solid #eef2f6; vertical-align:top; }}
    tr:last-child td {{ border-bottom:0; }}
    .num {{ text-align:right; font-variant-numeric:tabular-nums; font-weight:800; color:var(--ink); }}
    .pos {{ color:var(--green); }}
    .neg {{ color:var(--red); }}
    .flat {{ color:var(--amber); }}
    .pitch {{ margin-bottom:14px; }}
    .pitch p {{ margin-bottom:12px; }}
    .note {{ background:#eef6ff; border:1px solid #bfdbfe; color:#1e3a8a; border-radius:8px; padding:16px; }}
    @media (max-width:900px) {{ main {{ padding:20px; }} h1 {{ font-size:40px; }} .cards {{ grid-template-columns:1fr; }} table {{ min-width:760px; }} }}
  </style>
</head>
<body>
  <main>
    <header>
      <p class=\"eyebrow\">VC Deck Judge Benchmark</p>
      <h1>Four-Rubric Pitch Results</h1>
      <p class=\"lead\">Six before/after pitch pairs scored under four different rubrics. This checks whether rubric choice creates meaningfully different opinions instead of one generic judge response.</p>
    </header>

    <section>
      <h2>Summary By Rubric</h2>
      <div class=\"cards\">{render_summary(results['summary_by_rubric'])}</div>
    </section>

    <section>
      <h2>Pair/Rubric Matrix</h2>
      <div class=\"panel matrix-wrap\">
        <table>
          <thead><tr><th>Pair</th><th>Team</th><th>Rubric</th><th>A5</th><th>A8</th><th>Delta</th><th>Verdict</th></tr></thead>
          <tbody>{render_matrix(results['rows'])}</tbody>
        </table>
      </div>
    </section>

    <section>
      <h2>Pitch-Level Views</h2>
      {render_pitch_sections(results['pitches'])}
    </section>

    <section>
      <div class=\"note\">
        These are deterministic proxy results, not production LLM judge outputs. The useful finding is whether each rubric is sensitive to the type of improvement it is supposed to notice.
      </div>
    </section>
  </main>
</body>
</html>
"""
    out_path.write_text(body, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--pair-id", action="append", dest="pair_ids")
    args = parser.parse_args()

    pair_ids = args.pair_ids or SAMPLE_PAIR_IDS
    if len(pair_ids) < 5:
        raise SystemExit("Need at least 5 pair ids for this benchmark.")

    out_dir = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    results = build_results(pair_ids)
    (out_dir / "four_rubric_pitch_results.json").write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    write_csv(results["rows"], out_dir / "four_rubric_pitch_results.csv")
    write_markdown(results, out_dir / "four_rubric_pitch_report.md")
    write_html(results, out_dir / "four_rubric_pitch_presentation.html")

    print(
        json.dumps(
            {
                "out_dir": str(out_dir),
                "pitch_count": results["pitch_count"],
                "rubric_count": len(results["rubrics"]),
                "rows": len(results["rows"]),
                "summary_by_rubric": results["summary_by_rubric"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
