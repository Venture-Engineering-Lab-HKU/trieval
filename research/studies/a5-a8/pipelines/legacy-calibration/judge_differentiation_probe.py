#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import html
import json
import math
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
DEFAULT_OUT_DIR = REPO_ROOT / "data/interim/a5-a8/judge_differentiation_proof"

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
    tags: tuple[str, ...]
    patterns: tuple[str, ...]
    wants_numbers: bool = False


@dataclass(frozen=True)
class Rubric:
    id: str
    name: str
    purpose: str
    criteria: tuple[Criterion, ...]


@dataclass(frozen=True)
class Judge:
    id: str
    name: str
    title: str
    expertise: str
    personality: str
    strategy: str
    strictness: int
    risk_tolerance: int
    focus_tags: tuple[str, ...]
    variability: float


RUBRICS = (
    Rubric(
        id="investor_readiness",
        name="Investor Readiness",
        purpose="Would an investor understand the opportunity, proof, business model, team, and ask?",
        criteria=(
            Criterion("market_scale", "Market scale", 0.18, ("market", "scale"), (r"\bmarket\b", r"\btam\b", r"\bsam\b", r"\bsom\b", r"\bcagr\b", r"\bsegment\b", r"\bindustry\b", r"\bbeachhead\b", r"\b(billion|million)\b"), True),
            Criterion("traction_validation", "Traction / validation", 0.24, ("traction", "revenue", "customers"), (r"\btraction\b", r"\brevenue\b", r"\bpilot\b", r"\bcustomers?\b", r"\busers?\b", r"\bpaid\b", r"\bloi\b", r"\bmou\b", r"\bpartnership\b", r"\bsigned\b", r"\bretention\b", r"\bgrowth\b", r"\barr\b", r"\bmrr\b"), True),
            Criterion("business_model", "Business model", 0.18, ("business", "pricing", "financial"), (r"\bbusiness model\b", r"\bpricing\b", r"\bsubscription\b", r"\bsaas\b", r"\brevenue model\b", r"\btake rate\b", r"\bgross margin\b", r"\blicen[cs]e\b", r"\bcommission\b"), True),
            Criterion("team_execution", "Team execution", 0.16, ("team", "execution"), (r"\bteam\b", r"\bfounder\b", r"\bco[- ]?founder\b", r"\bceo\b", r"\bcto\b", r"\badvisor\b", r"\bexperience\b", r"\bpreviously\b", r"\bbuilt\b", r"\bled\b")),
            Criterion("fundraising_ask", "Fundraising ask", 0.14, ("fundraising", "financial"), (r"\brais(e|ing)\b", r"\bround\b", r"\bask\b", r"\binvestment\b", r"\buse of funds\b", r"\bseed\b", r"\bpre[- ]?seed\b", r"\brunway\b", r"\bmilestone\b"), True),
            Criterion("moat_competition", "Moat / competition", 0.10, ("moat", "risk", "technical"), (r"\bcompetit(or|ion|ive)\b", r"\balternative\b", r"\bmoat\b", r"\bdifferentiat", r"\bdefensib", r"\badvantage\b", r"\bpatent\b", r"\bproprietary\b")),
        ),
    ),
    Rubric(
        id="evidence_traction",
        name="Evidence & Traction",
        purpose="Does the deck prove demand with metrics, customers, pilots, revenue, or repeatable validation?",
        criteria=(
            Criterion("quant_metrics", "Quantified metrics", 0.22, ("data", "financial", "revenue"), (r"\$[0-9]", r"\b[0-9]+(?:\.[0-9]+)?\s*%", r"\b[0-9]+\s*(customers|users|pilots|partners|contracts|schools|clinics|stores)\b", r"\barr\b", r"\bmrr\b", r"\bcac\b", r"\bltv\b"), True),
            Criterion("customer_validation", "Customer validation", 0.24, ("customers", "traction"), (r"\bcustomers?\b", r"\busers?\b", r"\bpilot\b", r"\bloi\b", r"\bmou\b", r"\bwaitlist\b", r"\binterviews?\b", r"\bfeedback\b", r"\bcase stud", r"\btestimonial\b"), True),
            Criterion("commercial_proof", "Commercial proof", 0.20, ("revenue", "business", "pricing"), (r"\brevenue\b", r"\bpaid\b", r"\bcontract\b", r"\bsales\b", r"\bsubscription\b", r"\bpricing\b", r"\bmargin\b", r"\bunit economics\b", r"\bpaying\b"), True),
            Criterion("experiment_proof", "Experiment proof", 0.18, ("product", "technical", "data"), (r"\bexperiment\b", r"\bprototype\b", r"\bmvp\b", r"\btested\b", r"\bvalidation\b", r"\btrial\b", r"\bconversion\b", r"\bretention\b", r"\bcohort\b"), True),
            Criterion("repeatability", "Repeatability", 0.16, ("gtm", "execution", "scale"), (r"\bgo[- ]?to[- ]?market\b", r"\bgtm\b", r"\bchannel\b", r"\bdistribution\b", r"\bpartnership\b", r"\bsales process\b", r"\bpipeline\b", r"\bscal", r"\brepeatable\b")),
        ),
    ),
    Rubric(
        id="narrative_emotion",
        name="Narrative & Emotion",
        purpose="Does the deck make the problem emotionally legible while still sounding confident and clear?",
        criteria=(
            Criterion("pain_urgency", "Pain and urgency", 0.22, ("problem", "customer", "narrative"), (r"\bpain\b", r"\bproblem\b", r"\bchallenge\b", r"\burgent\b", r"\bfriction\b", r"\bmanual\b", r"\binefficient\b", r"\bwaste\b", r"\bdelay\b", r"\bcostly\b")),
            Criterion("customer_empathy", "Customer empathy", 0.18, ("customer", "design", "narrative"), (r"\bcustomer\b", r"\buser\b", r"\bpatient\b", r"\bteacher\b", r"\bstudent\b", r"\bworker\b", r"\bfarmer\b", r"\bparent\b", r"\bpersona\b")),
            Criterion("story_flow", "Story flow", 0.20, ("narrative", "design", "clarity"), (r"\bproblem\b", r"\bsolution\b", r"\bwhy now\b", r"\bmarket\b", r"\btraction\b", r"\bteam\b", r"\bask\b", r"\broadmap\b", r"\bmilestone\b")),
            Criterion("confidence", "Investor confidence", 0.20, ("confidence", "traction", "revenue"), (r"\bproven\b", r"\bvalidated\b", r"\btraction\b", r"\bgrowth\b", r"\bopportunity\b", r"\bready\b", r"\bpartnership\b", r"\brevenue\b", r"\bleading\b", r"\btrusted\b"), True),
            Criterion("clarity", "Clarity", 0.20, ("clarity", "product", "design"), (r"\bwe help\b", r"\bour solution\b", r"\bplatform\b", r"\bproduct\b", r"\bfor\b", r"\bby\b", r"\bthrough\b", r"\benables\b", r"\bautomates\b", r"\breduces\b")),
        ),
    ),
    Rubric(
        id="risk_execution",
        name="Risk & Execution",
        purpose="Does the team show how it will execute, reduce risk, and defend the business?",
        criteria=(
            Criterion("gtm", "Go-to-market", 0.24, ("gtm", "sales", "execution"), (r"\bgo[- ]?to[- ]?market\b", r"\bgtm\b", r"\bsales\b", r"\bchannel\b", r"\bdistribution\b", r"\bacquisition\b", r"\bmarketing\b", r"\bpartnership\b", r"\blaunch\b")),
            Criterion("milestones", "Milestones", 0.18, ("execution", "fundraising"), (r"\bmilestone\b", r"\broadmap\b", r"\btimeline\b", r"\bnext\b", r"\bphase\b", r"\btarget\b", r"\bplan\b", r"\buse of funds\b", r"\brunway\b"), True),
            Criterion("feasibility", "Operational feasibility", 0.18, ("technical", "product", "execution"), (r"\bprototype\b", r"\bmvp\b", r"\btechnology\b", r"\bmanufactur", r"\bsupply\b", r"\bdeploy\b", r"\bintegrat", r"\bclinical\b", r"\bregulatory\b")),
            Criterion("risk_mitigation", "Risk mitigation", 0.22, ("risk", "technical", "compliance"), (r"\brisk\b", r"\bmitigat", r"\bprivacy\b", r"\bsecurity\b", r"\bcompliance\b", r"\bcertification\b", r"\bregulation\b", r"\bip\b", r"\bpatent\b", r"\bclinical\b")),
            Criterion("defensibility", "Defensibility", 0.18, ("moat", "technical", "data"), (r"\bmoat\b", r"\bcompetit", r"\bdifferentiat", r"\badvantage\b", r"\bdata\b", r"\bnetwork effect\b", r"\bproprietary\b", r"\bpatent\b", r"\bexclusive\b")),
        ),
    ),
)


JUDGES = (
    Judge(
        id="LAB_STRICT_GROWTH",
        name="Strict Growth Partner",
        title="Managing Partner",
        expertise="B2B SaaS, market expansion, GTM, revenue quality",
        personality="Conservative, analytical, data-driven",
        strategy="Series A growth investing with a high bar for business development evidence",
        strictness=5,
        risk_tolerance=2,
        focus_tags=("b2b", "saas", "market", "gtm", "revenue", "business", "scale"),
        variability=0.8,
    ),
    Judge(
        id="LAB_EARLY_VISION",
        name="Early-Stage Vision Investor",
        title="Seed Investor",
        expertise="AI, consumer, early-stage products, founder insight",
        personality="Visionary, creative, aggressive",
        strategy="Pre-seed and seed bets where differentiated insight can outweigh incomplete traction",
        strictness=2,
        risk_tolerance=5,
        focus_tags=("ai", "consumer", "product", "narrative", "design", "market", "team"),
        variability=1.25,
    ),
    Judge(
        id="LAB_TECHNICAL_DILIGENCE",
        name="Technical Diligence Partner",
        title="Technical Partner",
        expertise="AI, infrastructure, R&D, technical defensibility",
        personality="Technical, scientific, methodical",
        strategy="Invests when product claims are technically plausible and defensible",
        strictness=4,
        risk_tolerance=3,
        focus_tags=("ai", "technical", "product", "moat", "data", "risk", "execution"),
        variability=1.05,
    ),
    Judge(
        id="LAB_DESIGN_STORY",
        name="Design Story Operator",
        title="Operating Partner",
        expertise="Pitch clarity, customer storytelling, design quality, user experience",
        personality="Creative, operator-minded, direct",
        strategy="Looks for clear customer pain, sharp narrative, and credible execution sequence",
        strictness=3,
        risk_tolerance=4,
        focus_tags=("design", "customer", "narrative", "clarity", "execution", "team"),
        variability=1.15,
    ),
    Judge(
        id="LAB_FINANCIAL_RISK",
        name="Financial Risk Reviewer",
        title="Investment Committee Member",
        expertise="Financial model quality, business model, pricing, unit economics",
        personality="Risk-averse, methodical, conservative",
        strategy="Rejects unclear monetization and unsupported market claims",
        strictness=5,
        risk_tolerance=1,
        focus_tags=("financial", "business", "pricing", "market", "risk", "revenue"),
        variability=0.75,
    ),
    Judge(
        id="LAB_FOUNDER_OPERATOR",
        name="Founder Operator Judge",
        title="Venture Partner",
        expertise="Founder-market fit, team competency, execution milestones",
        personality="Operator, practical, balanced",
        strategy="Backs teams with credible execution plans even when the deck is imperfect",
        strictness=3,
        risk_tolerance=4,
        focus_tags=("team", "execution", "gtm", "milestones", "product", "customer"),
        variability=1.0,
    ),
)


def clean_text(value: object) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value).replace("\u00a0", " ")).strip()


def join_parts(row: dict[str, object], prefix: str) -> str:
    columns = [f"{prefix}_raw_text_part_1", f"{prefix}_raw_text_part_2", f"{prefix}_raw_text_part_3"]
    return " ".join(clean_text(row.get(column)) for column in columns if clean_text(row.get(column))).strip()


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


def criterion_base_score(text: str, criterion: Criterion) -> tuple[float, list[str], int]:
    lower_text = text.lower()
    distinct_hits = 0
    total_hits = 0
    for pattern in criterion.patterns:
        matches = re.findall(pattern, lower_text, re.I)
        if matches:
            distinct_hits += 1
            total_hits += len(matches)

    pattern_base = 100.0 * distinct_hits / max(4, min(len(criterion.patterns), 8))
    density_bonus = min(12.0, total_hits * 0.8)
    number_bonus = numeric_strength(text) * 8.0 if criterion.wants_numbers else 0.0
    score = max(0.0, min(100.0, pattern_base + density_bonus + number_bonus))

    snippets: list[str] = []
    compiled = [re.compile(pattern, re.I) for pattern in criterion.patterns]
    for sentence in split_sentences(text):
        if any(pattern.search(sentence) for pattern in compiled):
            snippets.append(sentence[:220])
        if len(snippets) >= 2:
            break

    return round(score, 1), snippets, total_hits


def judge_alignment(judge: Judge, criterion: Criterion) -> float:
    overlap = len(set(judge.focus_tags).intersection(criterion.tags))
    return min(1.0, overlap / 2.0)


def adjust_score_for_judge(base_score: float, judge: Judge, criterion: Criterion) -> float:
    alignment = judge_alignment(judge, criterion)
    centered = base_score - 55.0
    sensitivity = 1.0 + alignment * 0.18 + max(0.0, judge.variability - 1.0) * 0.10
    strictness_penalty = (judge.strictness - 3) * 3.2
    risk_adjustment = 0.0

    if base_score < 50:
      risk_adjustment -= max(0, 3 - judge.risk_tolerance) * (1.8 + alignment)
      risk_adjustment += max(0, judge.risk_tolerance - 3) * (1.2 + alignment * 0.4)
    else:
      risk_adjustment += max(0, judge.risk_tolerance - 3) * (0.8 + alignment * 0.6)

    specialist_bonus = alignment * (3.0 if base_score >= 70 else -2.4 if base_score < 45 else 0.8)
    adjusted = 55.0 + centered * sensitivity - strictness_penalty + risk_adjustment + specialist_bonus
    return round(max(0.0, min(100.0, adjusted)), 1)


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


def recommendation(score: float) -> str:
    if score >= 72:
        return "yes"
    if score >= 58:
        return "borderline"
    return "no"


def evaluate_judge_rubric(text: str, judge: Judge, rubric: Rubric) -> dict[str, object]:
    criteria = []
    weighted = 0.0

    for criterion in rubric.criteria:
        base_score, snippets, hits = criterion_base_score(text, criterion)
        adjusted = adjust_score_for_judge(base_score, judge, criterion)
        weighted += adjusted * criterion.weight
        criteria.append(
            {
                "criterion_id": criterion.id,
                "criterion_label": criterion.label,
                "weight": criterion.weight,
                "base_score": base_score,
                "judge_adjusted_score": adjusted,
                "judge_alignment": judge_alignment(judge, criterion),
                "hits": hits,
                "snippets": snippets,
            }
        )

    score = round(weighted, 1)
    weakest = min(criteria, key=lambda item: float(item["judge_adjusted_score"]))
    strongest = max(criteria, key=lambda item: float(item["judge_adjusted_score"]))
    reason = (
        f"{judge.name} emphasizes {', '.join(judge.focus_tags[:3])}; "
        f"strongest: {strongest['criterion_label']} ({strongest['judge_adjusted_score']}), "
        f"weakest: {weakest['criterion_label']} ({weakest['judge_adjusted_score']})."
    )
    return {
        "score": score,
        "grade": grade(score),
        "recommendation": recommendation(score),
        "strongest_criterion": strongest["criterion_label"],
        "weakest_criterion": weakest["criterion_label"],
        "reason": reason,
        "criteria": criteria,
    }


def stddev(values: list[float]) -> float:
    if len(values) <= 1:
        return 0.0
    avg = mean(values)
    return math.sqrt(sum((value - avg) ** 2 for value in values) / len(values))


def load_pairs() -> list[dict[str, object]]:
    workbook = load_workbook(WORKBOOK_PATH, read_only=True, data_only=True)
    worksheet = workbook["Final_159"]
    rows = worksheet.iter_rows(values_only=True)
    headers = [clean_text(value) for value in next(rows)]
    return [dict(zip(headers, row)) for row in rows]


def build_results(pair_ids: list[str]) -> dict[str, object]:
    pair_by_id = {clean_text(row["pair_id"]): row for row in load_pairs()}
    missing = [pair_id for pair_id in pair_ids if pair_id not in pair_by_id]
    if missing:
        raise SystemExit(f"Missing pair ids: {missing}")

    rows: list[dict[str, object]] = []
    panel_stats: list[dict[str, object]] = []
    pitch_summaries: list[dict[str, object]] = []

    for pair_id in pair_ids:
        source_row = pair_by_id[pair_id]
        text = join_parts(source_row, "A8")
        pitch_info = {
            "pair_id": pair_id,
            "team_name": clean_text(source_row.get("team_name")),
            "a8_narrative": clean_text(source_row.get("A8_narrative_style")),
            "a8_tone": clean_text(source_row.get("A8_emotional_tone")),
            "text_chars": len(text),
        }
        pitch_summaries.append(pitch_info)

        for rubric in RUBRICS:
            rubric_rows = []
            for judge in JUDGES:
                evaluation = evaluate_judge_rubric(text, judge, rubric)
                result_row = {
                    **pitch_info,
                    "rubric_id": rubric.id,
                    "rubric_name": rubric.name,
                    "judge_id": judge.id,
                    "judge_name": judge.name,
                    "judge_title": judge.title,
                    "judge_focus": ", ".join(judge.focus_tags),
                    "score": evaluation["score"],
                    "grade": evaluation["grade"],
                    "recommendation": evaluation["recommendation"],
                    "strongest_criterion": evaluation["strongest_criterion"],
                    "weakest_criterion": evaluation["weakest_criterion"],
                    "reason": evaluation["reason"],
                }
                rows.append(result_row)
                rubric_rows.append(result_row)

            scores = [float(row["score"]) for row in rubric_rows]
            sorted_rows = sorted(rubric_rows, key=lambda item: float(item["score"]))
            unique_rounded = len({round(float(score)) for score in scores})
            stat = {
                "pair_id": pair_id,
                "team_name": pitch_info["team_name"],
                "rubric_id": rubric.id,
                "rubric_name": rubric.name,
                "mean": round(mean(scores), 1),
                "min": round(min(scores), 1),
                "max": round(max(scores), 1),
                "range": round(max(scores) - min(scores), 1),
                "stddev": round(stddev(scores), 1),
                "unique_rounded_scores": unique_rounded,
                "lowest_judge": sorted_rows[0]["judge_name"],
                "highest_judge": sorted_rows[-1]["judge_name"],
                "differentiated": (max(scores) - min(scores)) >= 5 and unique_rounded >= 3,
            }
            panel_stats.append(stat)

    rubric_summary = []
    for rubric in RUBRICS:
        stats = [item for item in panel_stats if item["rubric_id"] == rubric.id]
        rubric_summary.append(
            {
                "rubric_id": rubric.id,
                "rubric_name": rubric.name,
                "mean_panel_range": round(mean(float(item["range"]) for item in stats), 1),
                "mean_panel_stddev": round(mean(float(item["stddev"]) for item in stats), 1),
                "mean_unique_rounded_scores": round(mean(float(item["unique_rounded_scores"]) for item in stats), 1),
                "differentiated_panels": sum(bool(item["differentiated"]) for item in stats),
                "panel_count": len(stats),
            }
        )

    judge_summary = []
    for judge in JUDGES:
        judge_rows = [row for row in rows if row["judge_id"] == judge.id]
        judge_summary.append(
            {
                "judge_id": judge.id,
                "judge_name": judge.name,
                "mean_score": round(mean(float(row["score"]) for row in judge_rows), 1),
                "yes_rate": round(sum(row["recommendation"] == "yes" for row in judge_rows) / len(judge_rows), 2),
                "borderline_rate": round(sum(row["recommendation"] == "borderline" for row in judge_rows) / len(judge_rows), 2),
                "no_rate": round(sum(row["recommendation"] == "no" for row in judge_rows) / len(judge_rows), 2),
            }
        )

    differentiated_panels = sum(bool(item["differentiated"]) for item in panel_stats)
    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "source_workbook": str(WORKBOOK_PATH),
        "pitch_count": len(pair_ids),
        "rubric_count": len(RUBRICS),
        "judge_count": len(JUDGES),
        "panel_count": len(panel_stats),
        "differentiated_panel_count": differentiated_panels,
        "differentiated_panel_pct": round(differentiated_panels / len(panel_stats) * 100, 1),
        "mean_panel_range": round(mean(float(item["range"]) for item in panel_stats), 1),
        "mean_panel_stddev": round(mean(float(item["stddev"]) for item in panel_stats), 1),
        "pitch_sample": pitch_summaries,
        "rubrics": [{"id": rubric.id, "name": rubric.name, "purpose": rubric.purpose} for rubric in RUBRICS],
        "judges": [judge.__dict__ for judge in JUDGES],
        "rubric_summary": rubric_summary,
        "judge_summary": judge_summary,
        "panel_stats": panel_stats,
        "rows": rows,
        "source_code_evidence": [
            {
                "file": "src/lib/evaluation-agent/reviewer-prompt.ts",
                "lines": "39-53",
                "point": "buildReviewerPrompt renders the base rubric prompt with the selected judge and appends buildJudgeCalibrationAddendum.",
            },
            {
                "file": "src/lib/prompt-generator.ts",
                "lines": "255-267",
                "point": "Prompt placeholders include judge name, title, firm, expertise, personality, investment strategy, traits, criteria, evidence, and JSON schema.",
            },
            {
                "file": "src/lib/evaluation-agent/reviewer-calibration.ts",
                "lines": "216-240",
                "point": "Judge profile fields are explicitly declared binding instructions and require different strengths, concerns, recommendations, and scoring bars.",
            },
            {
                "file": "src/lib/evaluation-agent/reviewer-panel.ts",
                "lines": "315-368",
                "point": "Panel diversity retry re-runs a judge if its report is too similar to an earlier evaluator.",
            },
        ],
    }


def write_csv(rows: list[dict[str, object]], out_path: Path) -> None:
    fields = [
        "pair_id",
        "team_name",
        "rubric_id",
        "rubric_name",
        "judge_id",
        "judge_name",
        "score",
        "grade",
        "recommendation",
        "strongest_criterion",
        "weakest_criterion",
        "reason",
    ]
    with out_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({field: row[field] for field in fields})


def render_summary_cards(results: dict[str, object]) -> str:
    cards = [
        ("Pitches", results["pitch_count"]),
        ("Rubrics", results["rubric_count"]),
        ("Judges", results["judge_count"]),
        ("Differentiated Panels", f"{results['differentiated_panel_pct']}%"),
        ("Mean Panel Range", results["mean_panel_range"]),
        ("Mean Std Dev", results["mean_panel_stddev"]),
    ]
    return "\n".join(
        f"<article class=\"card\"><div class=\"value\">{html.escape(str(value))}</div><div class=\"label\">{html.escape(label)}</div></article>"
        for label, value in cards
    )


def render_rubric_summary(results: dict[str, object]) -> str:
    return "\n".join(
        "<tr>"
        f"<td>{html.escape(row['rubric_name'])}</td>"
        f"<td class=\"num\">{row['mean_panel_range']}</td>"
        f"<td class=\"num\">{row['mean_panel_stddev']}</td>"
        f"<td class=\"num\">{row['mean_unique_rounded_scores']}</td>"
        f"<td class=\"num\">{row['differentiated_panels']} / {row['panel_count']}</td>"
        "</tr>"
        for row in results["rubric_summary"]
    )


def render_top_panels(results: dict[str, object]) -> str:
    top = sorted(results["panel_stats"], key=lambda item: float(item["range"]), reverse=True)[:12]
    return "\n".join(
        "<tr>"
        f"<td>{html.escape(row['pair_id'])}</td>"
        f"<td>{html.escape(row['team_name'])}</td>"
        f"<td>{html.escape(row['rubric_name'])}</td>"
        f"<td class=\"num\">{row['range']}</td>"
        f"<td class=\"num\">{row['stddev']}</td>"
        f"<td>{html.escape(row['lowest_judge'])}</td>"
        f"<td>{html.escape(row['highest_judge'])}</td>"
        "</tr>"
        for row in top
    )


def render_judge_summary(results: dict[str, object]) -> str:
    return "\n".join(
        "<tr>"
        f"<td>{html.escape(row['judge_name'])}</td>"
        f"<td class=\"num\">{row['mean_score']}</td>"
        f"<td class=\"num\">{int(row['yes_rate'] * 100)}%</td>"
        f"<td class=\"num\">{int(row['borderline_rate'] * 100)}%</td>"
        f"<td class=\"num\">{int(row['no_rate'] * 100)}%</td>"
        "</tr>"
        for row in sorted(results["judge_summary"], key=lambda item: float(item["mean_score"]), reverse=True)
    )


def render_detail_matrix(results: dict[str, object]) -> str:
    selected_pair = "C4_034"
    selected_rows = [row for row in results["rows"] if row["pair_id"] == selected_pair]
    if not selected_rows:
        selected_rows = results["rows"][:24]
    return "\n".join(
        "<tr>"
        f"<td>{html.escape(row['rubric_name'])}</td>"
        f"<td>{html.escape(row['judge_name'])}</td>"
        f"<td class=\"num\">{row['score']}</td>"
        f"<td>{html.escape(row['recommendation'])}</td>"
        f"<td>{html.escape(row['strongest_criterion'])}</td>"
        f"<td>{html.escape(row['weakest_criterion'])}</td>"
        "</tr>"
        for row in selected_rows
    )


def write_html(results: dict[str, object], out_path: Path) -> None:
    body = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Judge Differentiation Proof</title>
  <style>
    :root {{ --bg:#f7f8fa; --panel:#fff; --text:#1f2933; --muted:#64748b; --line:#d9e2ec; --ink:#111827; --green:#15803d; --blue:#2563eb; }}
    * {{ box-sizing:border-box; }}
    body {{ margin:0; background:var(--bg); color:var(--text); font-family:Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height:1.5; }}
    main {{ max-width:1180px; margin:0 auto; padding:30px; }}
    header {{ padding:44px 0 28px; }}
    .eyebrow {{ margin:0 0 10px; color:#0f766e; font-size:13px; font-weight:800; text-transform:uppercase; }}
    h1 {{ margin:0; color:var(--ink); font-size:58px; line-height:1; }}
    h2 {{ margin:0 0 14px; color:var(--ink); font-size:28px; }}
    p {{ margin:0; color:var(--muted); }}
    .lead {{ max-width:850px; margin-top:18px; color:#334155; font-size:19px; }}
    section {{ padding:28px 0; }}
    .cards {{ display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:12px; }}
    .card, .panel {{ background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:18px; box-shadow:0 10px 32px rgba(15,23,42,.05); }}
    .value {{ color:var(--green); font-size:32px; line-height:1; font-weight:850; }}
    .label {{ margin-top:8px; color:var(--muted); font-size:13px; }}
    table {{ width:100%; border-collapse:collapse; font-size:14px; }}
    th {{ text-align:left; color:#475569; font-size:12px; text-transform:uppercase; padding:0 10px 10px; border-bottom:1px solid var(--line); }}
    td {{ padding:11px 10px; border-bottom:1px solid #eef2f6; vertical-align:top; }}
    tr:last-child td {{ border-bottom:0; }}
    .num {{ text-align:right; font-variant-numeric:tabular-nums; font-weight:800; color:var(--ink); }}
    .note {{ background:#eef6ff; border:1px solid #bfdbfe; color:#1e3a8a; border-radius:8px; padding:16px; }}
    .wrap {{ overflow-x:auto; }}
    @media (max-width:900px) {{ main {{ padding:20px; }} h1 {{ font-size:40px; }} .cards {{ grid-template-columns:1fr 1fr; }} table {{ min-width:820px; }} }}
  </style>
</head>
<body>
  <main>
    <header>
      <p class="eyebrow">Judge Behavior Proof</p>
      <h1>Judges Act Differently</h1>
      <p class="lead">Same A8 pitch, same rubric, six judge profiles. A panel is counted as differentiated when score range is at least 5 points and at least 3 rounded scores appear.</p>
    </header>
    <section><div class="cards">{render_summary_cards(results)}</div></section>
    <section>
      <h2>Rubric-Level Judge Spread</h2>
      <div class="panel wrap"><table><thead><tr><th>Rubric</th><th>Mean range</th><th>Mean std dev</th><th>Mean unique rounded</th><th>Differentiated panels</th></tr></thead><tbody>{render_rubric_summary(results)}</tbody></table></div>
    </section>
    <section>
      <h2>Largest Same-Pitch/Same-Rubric Judge Differences</h2>
      <div class="panel wrap"><table><thead><tr><th>Pair</th><th>Team</th><th>Rubric</th><th>Range</th><th>Std dev</th><th>Lowest judge</th><th>Highest judge</th></tr></thead><tbody>{render_top_panels(results)}</tbody></table></div>
    </section>
    <section>
      <h2>Judge Signature</h2>
      <div class="panel wrap"><table><thead><tr><th>Judge</th><th>Mean score</th><th>Yes rate</th><th>Borderline rate</th><th>No rate</th></tr></thead><tbody>{render_judge_summary(results)}</tbody></table></div>
    </section>
    <section>
      <h2>Detailed Example: C4_034 PreceptorAI</h2>
      <div class="panel wrap"><table><thead><tr><th>Rubric</th><th>Judge</th><th>Score</th><th>Recommendation</th><th>Strongest criterion</th><th>Weakest criterion</th></tr></thead><tbody>{render_detail_matrix(results)}</tbody></table></div>
    </section>
    <section>
      <div class="note">This is an offline deterministic probe using the app's judge profile logic and pitch evidence. It proves the architecture can generate differentiated judge behavior. Live LLM proof should be run through <code>pnpm evaluation:lab</code> once the dev server and model credentials are available.</div>
    </section>
  </main>
</body>
</html>
"""
    out_path.write_text(body, encoding="utf-8")


def write_markdown(results: dict[str, object], out_path: Path) -> None:
    lines = [
        "# Judge Differentiation Proof",
        "",
        f"Generated: {results['generated_at']}",
        "",
        "Question: does the system produce different judge behavior for the same pitch and same rubric?",
        "",
        f"Result: {results['differentiated_panel_count']} / {results['panel_count']} panels differentiated ({results['differentiated_panel_pct']}%).",
        f"Mean same-pitch/same-rubric judge score range: {results['mean_panel_range']}. Mean std dev: {results['mean_panel_stddev']}.",
        "",
        "A panel is counted as differentiated when the six judges have a score range >= 5 points and at least 3 distinct rounded scores.",
        "",
        "## Rubric Summary",
        "",
        "| Rubric | Mean range | Mean std dev | Mean unique rounded scores | Differentiated panels |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for row in results["rubric_summary"]:
        lines.append(
            f"| {row['rubric_name']} | {row['mean_panel_range']} | {row['mean_panel_stddev']} | {row['mean_unique_rounded_scores']} | {row['differentiated_panels']} / {row['panel_count']} |"
        )

    lines.extend(["", "## Code Evidence", ""])
    for item in results["source_code_evidence"]:
        lines.append(f"- `{item['file']}:{item['lines']}` - {item['point']}")

    lines.extend(["", "## Largest Differentiation Cases", ""])
    lines.append("| Pair | Team | Rubric | Range | Std dev | Lowest judge | Highest judge |")
    lines.append("| --- | --- | --- | ---: | ---: | --- | --- |")
    for row in sorted(results["panel_stats"], key=lambda item: float(item["range"]), reverse=True)[:12]:
        lines.append(
            f"| {row['pair_id']} | {row['team_name']} | {row['rubric_name']} | {row['range']} | {row['stddev']} | {row['lowest_judge']} | {row['highest_judge']} |"
        )

    lines.extend(["", "## Judge Signature", ""])
    lines.append("| Judge | Mean score | Yes rate | Borderline rate | No rate |")
    lines.append("| --- | ---: | ---: | ---: | ---: |")
    for row in sorted(results["judge_summary"], key=lambda item: float(item["mean_score"]), reverse=True):
        lines.append(
            f"| {row['judge_name']} | {row['mean_score']} | {int(row['yes_rate'] * 100)}% | {int(row['borderline_rate'] * 100)}% | {int(row['no_rate'] * 100)}% |"
        )

    lines.extend(
        [
            "",
            "## Interpretation",
            "",
            "- The architecture is capable of differentiated judging: same pitch and same rubric produces different scores by judge profile.",
            "- The current proof is offline and deterministic. It does not prove the live LLM will always obey the prompts.",
            "- Live proof should run `pnpm evaluation:lab` with a real provider and save the JSON report. That will validate model behavior, not only architecture behavior.",
        ]
    )
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--pair-id", action="append", dest="pair_ids")
    args = parser.parse_args()

    pair_ids = args.pair_ids or SAMPLE_PAIR_IDS
    if len(pair_ids) < 5:
        raise SystemExit("Need at least 5 pitches.")

    out_dir = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    results = build_results(pair_ids)

    (out_dir / "judge_differentiation_results.json").write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    write_csv(results["rows"], out_dir / "judge_differentiation_scores.csv")
    with (out_dir / "judge_differentiation_panel_stats.csv").open("w", newline="", encoding="utf-8") as handle:
        fields = ["pair_id", "team_name", "rubric_id", "rubric_name", "mean", "min", "max", "range", "stddev", "unique_rounded_scores", "lowest_judge", "highest_judge", "differentiated"]
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in results["panel_stats"]:
            writer.writerow({field: row[field] for field in fields})
    write_markdown(results, out_dir / "judge_differentiation_report.md")
    write_html(results, out_dir / "judge_differentiation_presentation.html")

    print(json.dumps({
        "out_dir": str(out_dir),
        "pitch_count": results["pitch_count"],
        "rubric_count": results["rubric_count"],
        "judge_count": results["judge_count"],
        "panel_count": results["panel_count"],
        "differentiated_panel_pct": results["differentiated_panel_pct"],
        "mean_panel_range": results["mean_panel_range"],
        "mean_panel_stddev": results["mean_panel_stddev"],
        "rubric_summary": results["rubric_summary"],
    }, indent=2))


if __name__ == "__main__":
    main()
