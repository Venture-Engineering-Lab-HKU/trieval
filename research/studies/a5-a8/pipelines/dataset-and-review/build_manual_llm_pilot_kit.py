#!/usr/bin/env python3
"""Build a manual LLM pilot kit for Dr. Li style pitch-deck evaluation."""

from __future__ import annotations

import csv
import html
import os
import random
import re
import shutil
import subprocess
import textwrap
import zipfile
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation


ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "downloads" / "assignment-list-drive-v1" / "cohort_3-_a8"
OUTPUT_DIR = ROOT / "manual_llm_pilot_kit_2026-06-30"
LLM_UPLOAD_DIR = ROOT / "UPLOAD_TO_LLM_ONLY_2026-06-30"
SEED = 20260630
DECK_COUNT = 10
REPEATS = 2
RECOMMENDED_LLM = "Gemini web app or Google AI Studio with direct PDF upload"

JUDGES = [
    {
        "id": "J01_EARLY_STAGE_VISION",
        "name": "Early-Stage Vision Investor",
        "stance": "Upside tolerant seed investor",
        "lens": "Looks for a large opportunity, founder insight, emotional pull, and credible early proof. Tolerates incompleteness if upside is strong.",
    },
    {
        "id": "J02_FINANCIAL_RISK",
        "name": "Financial Risk Reviewer",
        "stance": "Commercially strict investment committee member",
        "lens": "Looks for revenue logic, pricing, unit economics, market size quality, cash needs, and financial defensibility. Penalizes unsupported claims.",
    },
    {
        "id": "J03_TECHNICAL_DILIGENCE",
        "name": "Technical Diligence Partner",
        "stance": "Feasibility and defensibility focused",
        "lens": "Looks for product feasibility, technology depth, implementation risk, moat, data quality, and evidence that the solution can be built and scaled.",
    },
    {
        "id": "J04_DESIGN_STORY",
        "name": "Design Story Operator",
        "stance": "Narrative, UX, and clarity sensitive",
        "lens": "Looks for clear story flow, visual communication, customer empathy, demo quality, and whether the deck makes the problem and solution easy to believe.",
    },
    {
        "id": "J05_MARKET_ADOPTION",
        "name": "Market Adoption Reviewer",
        "stance": "Customer adoption and GTM focused",
        "lens": "Looks for specific users, adoption path, distribution channels, sales motion, willingness to pay, behavior change friction, and repeatable growth loops.",
    },
]

RUBRIC = [
    ("Investor readiness", "Opportunity, team, business model, ask, and investability."),
    ("Evidence and traction", "Metrics, customers, pilots, revenue, validation, and repeatability."),
    ("Narrative and emotion", "Pain, empathy, story flow, confidence, and clarity."),
    ("Risk and execution", "GTM, milestones, feasibility, risk mitigation, and defensibility."),
    ("Visual and deck quality", "Slide design, information hierarchy, demo quality, visual proof, and professionalism."),
]

OUTPUT_COLUMNS = [
    "kit_run_id",
    "deck_id",
    "deck_file",
    "team_name",
    "judge_id",
    "judge_name",
    "repeat_number",
    "llm_to_use",
    "exact_model_used",
    "run_date",
    "overall_score_0_100",
    "recommendation",
    "investor_readiness_0_10",
    "evidence_traction_0_10",
    "narrative_emotion_0_10",
    "risk_execution_0_10",
    "visual_deck_quality_0_10",
    "strengths",
    "concerns",
    "recommendations",
    "slide_references",
    "persona_effect_notes",
    "raw_output_file",
    "status",
]


def clean_team_name(path: Path) -> str:
    stem = path.stem
    stem = re.sub(r"^team_", "", stem)
    stem = re.sub(r"-cohort_3-_a8_.*$", "", stem)
    stem = stem.replace("_-_", "_")
    stem = stem.replace("_", " ")
    stem = re.sub(r"\s+", " ", stem).strip()
    return stem.title() or path.stem


def safe_name(value: str) -> str:
    value = value.lower().strip()
    value = re.sub(r"[^a-z0-9]+", "_", value)
    return value.strip("_") or "deck"


def select_decks() -> list[Path]:
    pdfs = sorted(SOURCE_DIR.glob("*.pdf"))
    if len(pdfs) < DECK_COUNT:
        raise RuntimeError(f"Need at least {DECK_COUNT} PDFs in {SOURCE_DIR}, found {len(pdfs)}")
    rng = random.Random(SEED)
    return sorted(rng.sample(pdfs, DECK_COUNT), key=lambda p: clean_team_name(p))


def write_csv(path: Path, rows: list[dict[str, object]], fieldnames: list[str]) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def style_header(ws, row: int, start_col: int, end_col: int) -> None:
    fill = PatternFill("solid", fgColor="111827")
    font = Font(color="FFFFFF", bold=True)
    for col in range(start_col, end_col + 1):
        cell = ws.cell(row=row, column=col)
        cell.fill = fill
        cell.font = font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


def set_widths(ws, widths: dict[str, float]) -> None:
    for col, width in widths.items():
        ws.column_dimensions[col].width = width


def add_table_border(ws, min_row: int, max_row: int, min_col: int, max_col: int) -> None:
    border = Border(
        left=Side(style="thin", color="D1D5DB"),
        right=Side(style="thin", color="D1D5DB"),
        top=Side(style="thin", color="D1D5DB"),
        bottom=Side(style="thin", color="D1D5DB"),
    )
    for row in ws.iter_rows(min_row=min_row, max_row=max_row, min_col=min_col, max_col=max_col):
        for cell in row:
            cell.border = border
            cell.alignment = Alignment(vertical="top", wrap_text=True)


def build_workbook(output_path: Path, deck_rows: list[dict[str, object]]) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Instructions"

    title_fill = PatternFill("solid", fgColor="E2F6D5")
    section_fill = PatternFill("solid", fgColor="F8FAFC")
    accent = "163300"

    ws["A1"] = "Manual LLM Pilot Kit - Cohort 3 A8"
    ws["A1"].font = Font(size=18, bold=True, color=accent)
    ws["A1"].fill = title_fill
    ws.merge_cells("A1:H1")
    ws["A3"] = "Recommended LLM"
    ws["B3"] = RECOMMENDED_LLM
    ws["A4"] = "Random seed"
    ws["B4"] = SEED
    ws["A5"] = "Evaluation count"
    ws["B5"] = f"{DECK_COUNT} decks x {len(JUDGES)} judges x {REPEATS} repeats = {DECK_COUNT * len(JUDGES) * REPEATS} manual records"
    ws["A7"] = "How to use this workbook"
    ws["A7"].font = Font(bold=True, color=accent)
    steps = [
        "Open one selected PDF in Gemini or Google AI Studio.",
        "Use the prompt from the Prompt sheet, replacing the judge persona block.",
        "Run each deck-judge combination twice in separate clean chats.",
        "Paste raw output into a text file under raw_outputs, then enter parsed values in Run Records.",
        "Record the exact model name shown by the LLM interface.",
    ]
    for idx, step in enumerate(steps, start=8):
        ws.cell(idx, 1).value = f"{idx - 7}."
        ws.cell(idx, 2).value = step
    set_widths(ws, {"A": 14, "B": 88, "C": 20, "D": 20, "E": 20, "F": 20, "G": 20, "H": 20})
    for row in range(3, 6):
        ws.cell(row, 1).font = Font(bold=True)
        ws.cell(row, 1).fill = section_fill
    ws.freeze_panes = "A7"

    decks_ws = wb.create_sheet("Decks")
    deck_headers = ["deck_id", "team_name", "kit_file", "source_path", "file_size_mb"]
    decks_ws.append(deck_headers)
    for row in deck_rows:
        decks_ws.append([row[h] for h in deck_headers])
    style_header(decks_ws, 1, 1, len(deck_headers))
    set_widths(decks_ws, {"A": 12, "B": 28, "C": 46, "D": 100, "E": 14})
    add_table_border(decks_ws, 1, len(deck_rows) + 1, 1, len(deck_headers))
    decks_ws.freeze_panes = "A2"

    judges_ws = wb.create_sheet("Judges")
    judges_ws.append(["judge_id", "judge_name", "stance", "lens"])
    for judge in JUDGES:
        judges_ws.append([judge["id"], judge["name"], judge["stance"], judge["lens"]])
    style_header(judges_ws, 1, 1, 4)
    set_widths(judges_ws, {"A": 26, "B": 30, "C": 38, "D": 90})
    add_table_border(judges_ws, 1, len(JUDGES) + 1, 1, 4)
    judges_ws.freeze_panes = "A2"

    rubric_ws = wb.create_sheet("Rubric")
    rubric_ws.append(["rubric_dimension", "definition"])
    for name, definition in RUBRIC:
        rubric_ws.append([name, definition])
    style_header(rubric_ws, 1, 1, 2)
    set_widths(rubric_ws, {"A": 32, "B": 92})
    add_table_border(rubric_ws, 1, len(RUBRIC) + 1, 1, 2)

    prompt_ws = wb.create_sheet("Prompt")
    prompt_ws["A1"] = "Manual Evaluation Prompt"
    prompt_ws["A1"].font = Font(size=16, bold=True, color=accent)
    prompt_ws["A3"] = manual_prompt_template()
    prompt_ws["A3"].alignment = Alignment(wrap_text=True, vertical="top")
    prompt_ws.column_dimensions["A"].width = 120
    prompt_ws.row_dimensions[3].height = 520

    records_ws = wb.create_sheet("Run Records")
    records_ws.append(OUTPUT_COLUMNS)
    rows = []
    for deck in deck_rows:
        for judge in JUDGES:
            for repeat in range(1, REPEATS + 1):
                rows.append({
                    "kit_run_id": f"{deck['deck_id']}_{judge['id']}_R{repeat}",
                    "deck_id": deck["deck_id"],
                    "deck_file": deck["kit_file"],
                    "team_name": deck["team_name"],
                    "judge_id": judge["id"],
                    "judge_name": judge["name"],
                    "repeat_number": repeat,
                    "llm_to_use": RECOMMENDED_LLM,
                    "exact_model_used": "",
                    "run_date": "",
                    "overall_score_0_100": "",
                    "recommendation": "",
                    "investor_readiness_0_10": "",
                    "evidence_traction_0_10": "",
                    "narrative_emotion_0_10": "",
                    "risk_execution_0_10": "",
                    "visual_deck_quality_0_10": "",
                    "strengths": "",
                    "concerns": "",
                    "recommendations": "",
                    "slide_references": "",
                    "persona_effect_notes": "",
                    "raw_output_file": f"raw_outputs/{deck['deck_id']}_{judge['id']}_R{repeat}.txt",
                    "status": "not_run",
                })
    for row in rows:
        records_ws.append([row[col] for col in OUTPUT_COLUMNS])
    style_header(records_ws, 1, 1, len(OUTPUT_COLUMNS))
    records_ws.freeze_panes = "A2"
    records_ws.auto_filter.ref = f"A1:X{len(rows) + 1}"
    set_widths(records_ws, {
        "A": 34, "B": 10, "C": 44, "D": 28, "E": 28, "F": 30, "G": 12, "H": 42, "I": 24, "J": 16,
        "K": 18, "L": 18, "M": 18, "N": 18, "O": 18, "P": 18, "Q": 18, "R": 42, "S": 42, "T": 42,
        "U": 42, "V": 42, "W": 44, "X": 14,
    })
    add_table_border(records_ws, 1, len(rows) + 1, 1, len(OUTPUT_COLUMNS))
    for col in ["K", "M", "N", "O", "P", "Q"]:
        records_ws.conditional_formatting.add(
            f"{col}2:{col}{len(rows) + 1}",
            CellIsRule(operator="between", formula=["80", "100"], fill=PatternFill("solid", fgColor="D9F99D")),
        )
        records_ws.conditional_formatting.add(
            f"{col}2:{col}{len(rows) + 1}",
            CellIsRule(operator="between", formula=["0", "49.99"], fill=PatternFill("solid", fgColor="FEE2E2")),
        )
    recommendation_dv = DataValidation(type="list", formula1='"yes,borderline,no"', allow_blank=True)
    status_dv = DataValidation(type="list", formula1='"not_run,complete,error,needs_review"', allow_blank=False)
    records_ws.add_data_validation(recommendation_dv)
    records_ws.add_data_validation(status_dv)
    recommendation_dv.add(f"L2:L{len(rows) + 1}")
    status_dv.add(f"X2:X{len(rows) + 1}")

    summary_ws = wb.create_sheet("Summary")
    summary_ws["A1"] = "Pilot Tracking Summary"
    summary_ws["A1"].font = Font(size=18, bold=True, color=accent)
    summary_ws["A3"] = "Total planned records"
    summary_ws["B3"] = len(rows)
    summary_ws["A4"] = "Completed records"
    summary_ws["B4"] = '=COUNTIF(\'Run Records\'!X:X,"complete")'
    summary_ws["A5"] = "Average overall score"
    summary_ws["B5"] = '=IFERROR(AVERAGE(\'Run Records\'!K:K),"")'
    summary_ws["A6"] = "Repeat consistency note"
    summary_ws["B6"] = "After filling both repeats, compare same deck+judge repeat 1 vs repeat 2."
    summary_ws["A8"] = "Average by judge"
    summary_ws["A8"].font = Font(bold=True, color=accent)
    summary_ws.append([])
    summary_ws.append(["judge_name", "planned_records", "completed_records", "average_score"])
    start = 11
    for idx, judge in enumerate(JUDGES, start=start):
        summary_ws.cell(idx, 1).value = judge["name"]
        summary_ws.cell(idx, 2).value = f'=COUNTIF(\'Run Records\'!F:F,A{idx})'
        summary_ws.cell(idx, 3).value = f'=COUNTIFS(\'Run Records\'!F:F,A{idx},\'Run Records\'!X:X,"complete")'
        summary_ws.cell(idx, 4).value = f'=IFERROR(AVERAGEIF(\'Run Records\'!F:F,A{idx},\'Run Records\'!K:K),"")'
    style_header(summary_ws, 10, 1, 4)
    set_widths(summary_ws, {"A": 34, "B": 20, "C": 22, "D": 18, "F": 2, "G": 24, "H": 18})
    add_table_border(summary_ws, 10, start + len(JUDGES) - 1, 1, 4)
    chart = BarChart()
    chart.title = "Average score by judge"
    chart.y_axis.title = "Score"
    chart.x_axis.title = "Judge"
    data = Reference(summary_ws, min_col=4, min_row=10, max_row=start + len(JUDGES) - 1)
    cats = Reference(summary_ws, min_col=1, min_row=start, max_row=start + len(JUDGES) - 1)
    chart.add_data(data, titles_from_data=True)
    chart.set_categories(cats)
    chart.height = 8
    chart.width = 16
    summary_ws.add_chart(chart, "F8")

    for sheet in wb.worksheets:
        sheet.sheet_view.showGridLines = False

    wb.save(output_path)


def manual_prompt_template() -> str:
    rubric_text = "\n".join([f"- {name}: {definition}" for name, definition in RUBRIC])
    return f"""You are evaluating one A8 pitch-deck PDF. Use a fresh chat with no memory and do not refer to prior runs.

Recommended model for this pilot: {RECOMMENDED_LLM}

JUDGE PERSONA
Replace this block with one judge from the Judges sheet.

TASK
Read the PDF directly, including text, charts, visual hierarchy, screenshots, diagrams, and slide design. Evaluate only what is visible in the deck. Do not assume facts not shown.

RUBRIC
{rubric_text}

OUTPUT FORMAT
Return a structured evaluation with:
1. overall_score_0_100
2. recommendation: yes, borderline, or no
3. five dimension scores from 0 to 10:
   - investor_readiness
   - evidence_traction
   - narrative_emotion
   - risk_execution
   - visual_deck_quality
4. strengths: 3 concise bullets
5. concerns: 3 concise bullets
6. recommendations: 3 concise bullets
7. slide_references: cite slide/page numbers used as evidence
8. persona_effect_notes: explain how this judge persona affected the evaluation

IMPORTANT RULES
- Score the actual deck, not the business idea in isolation.
- Mention visual evidence where it matters.
- Be consistent across repeats, but do not copy earlier answers.
- If information is missing, say it is missing rather than inventing it.
"""


def write_prompt_files(prompt_dir: Path) -> None:
    prompt_dir.mkdir(parents=True, exist_ok=True)
    (prompt_dir / "00_recommended_llm.txt").write_text(
        f"Use: {RECOMMENDED_LLM}\n\nReason: this pilot needs direct PDF/visual understanding, not text-only extraction.\nRecord the exact model shown in the UI for every run.\n",
        encoding="utf-8",
    )
    (prompt_dir / "01_manual_prompt_template.md").write_text(manual_prompt_template(), encoding="utf-8")
    judge_lines = ["# Judge Personas\n"]
    for judge in JUDGES:
        judge_lines.append(f"## {judge['id']} - {judge['name']}\n")
        judge_lines.append(f"Stance: {judge['stance']}\n\n")
        judge_lines.append(f"Lens: {judge['lens']}\n\n")
    (prompt_dir / "02_judge_personas.md").write_text("".join(judge_lines), encoding="utf-8")
    rubric_lines = ["# Pilot Rubric\n"]
    for name, definition in RUBRIC:
        rubric_lines.append(f"- **{name}:** {definition}\n")
    (prompt_dir / "03_rubric.md").write_text("".join(rubric_lines), encoding="utf-8")


def combined_upload_prompt() -> str:
    judge_blocks = []
    for judge in JUDGES:
        judge_blocks.append(
            f"""## {judge['id']} - {judge['name']}
Stance: {judge['stance']}
Lens: {judge['lens']}
"""
        )
    rubric_lines = "\n".join([f"- {name}: {definition}" for name, definition in RUBRIC])
    return f"""# Prompt, Judges, And Rubric

Use this one file with the selected pitch-deck PDFs.

Recommended LLM: {RECOMMENDED_LLM}

## What To Do
Evaluate the uploaded A8 pitch-deck PDF directly. Read the PDF visually, including text, charts, screenshots, diagrams, slide hierarchy, and design quality.

For the pilot, run each deck with each judge twice in separate fresh chats with no memory/history. Record the exact model shown by the LLM interface.

## Judges
{chr(10).join(judge_blocks)}

## Rubric
{rubric_lines}

## Output Format For Each Run
Return:

1. deck_file
2. judge_id
3. judge_name
4. repeat_number
5. overall_score_0_100
6. recommendation: yes, borderline, or no
7. investor_readiness_0_10
8. evidence_traction_0_10
9. narrative_emotion_0_10
10. risk_execution_0_10
11. visual_deck_quality_0_10
12. strengths: 3 bullets
13. concerns: 3 bullets
14. recommendations: 3 bullets
15. slide_references: slide/page numbers used as evidence
16. persona_effect_notes: explain how this judge persona affected the evaluation

## Rules
- Score the actual deck, not the idea in isolation.
- Do not invent facts not visible in the PDF.
- Mention visual evidence where it affects the evaluation.
- If information is missing, say it is missing.
- Keep each run independent. Do not use memory from earlier runs.
"""


def write_llm_upload_folder(deck_rows: list[dict[str, object]], selected_dir: Path) -> None:
    if LLM_UPLOAD_DIR.exists():
        shutil.rmtree(LLM_UPLOAD_DIR)
    LLM_UPLOAD_DIR.mkdir(parents=True)
    (LLM_UPLOAD_DIR / "00_PROMPT_JUDGES_RUBRIC.md").write_text(combined_upload_prompt(), encoding="utf-8")
    for row in deck_rows:
        shutil.copy2(selected_dir / str(row["kit_file"]), LLM_UPLOAD_DIR / str(row["kit_file"]))


def build_html(deck_rows: list[dict[str, object]]) -> str:
    deck_cards = "\n".join(
        f"<tr><td>{html.escape(str(row['deck_id']))}</td><td>{html.escape(str(row['team_name']))}</td><td>{html.escape(str(row['kit_file']))}</td><td>{html.escape(str(row['file_size_mb']))}</td></tr>"
        for row in deck_rows
    )
    judge_cards = "\n".join(
        f"<div class='card'><h3>{html.escape(judge['name'])}</h3><p class='stance'>{html.escape(judge['stance'])}</p><p>{html.escape(judge['lens'])}</p></div>"
        for judge in JUDGES
    )
    rubric_cards = "\n".join(
        f"<li><strong>{html.escape(name)}</strong><span>{html.escape(definition)}</span></li>"
        for name, definition in RUBRIC
    )
    return f"""<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Manual LLM Pilot Kit</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; color: #111827; background: #f5f7f2; }}
    .page {{ max-width: 1060px; margin: 0 auto; padding: 44px; }}
    .hero {{ background: #0e0f0c; color: white; border-radius: 24px; padding: 34px; }}
    h1 {{ margin: 0; font-size: 34px; line-height: 1.1; }}
    h2 {{ margin: 34px 0 14px; font-size: 24px; }}
    h3 {{ margin: 0 0 8px; font-size: 17px; }}
    p {{ line-height: 1.55; }}
    .meta {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 24px; }}
    .metric {{ background: #e2f6d5; color: #163300; border-radius: 16px; padding: 16px; }}
    .metric b {{ display: block; font-size: 24px; }}
    .metric span {{ font-size: 12px; font-weight: 800; text-transform: uppercase; }}
    .panel {{ background: white; border: 1px solid #d9dfd2; border-radius: 20px; padding: 22px; margin-top: 18px; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
    th {{ background: #111827; color: white; text-align: left; padding: 10px; }}
    td {{ border-bottom: 1px solid #e5e7eb; padding: 9px 10px; vertical-align: top; }}
    .grid {{ display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }}
    .card {{ background: #fbfcf8; border: 1px solid #d9dfd2; border-radius: 16px; padding: 16px; }}
    .stance {{ font-weight: 800; color: #365314; margin: 0 0 8px; }}
    ol li, ul li {{ margin-bottom: 9px; line-height: 1.45; }}
    ul.rubric {{ list-style: none; padding-left: 0; }}
    ul.rubric li {{ background: #fbfcf8; border: 1px solid #d9dfd2; border-radius: 14px; padding: 12px 14px; }}
    ul.rubric span {{ display: block; margin-top: 4px; color: #4b5563; }}
    .callout {{ background: #fff7d6; border: 1px solid #f1dc8a; border-radius: 16px; padding: 16px; }}
    code {{ background: #eef2e9; padding: 2px 5px; border-radius: 6px; }}
  </style>
</head>
<body>
  <div class="page">
    <section class="hero">
      <h1>Manual LLM Pilot Kit</h1>
      <p>Cohort 3 A8 pitch-deck evaluation package for testing how judge personas affect an AI evaluator.</p>
      <div class="meta">
        <div class="metric"><span>Decks</span><b>{DECK_COUNT}</b></div>
        <div class="metric"><span>Judges</span><b>{len(JUDGES)}</b></div>
        <div class="metric"><span>Repeats</span><b>{REPEATS}</b></div>
        <div class="metric"><span>Records</span><b>{DECK_COUNT * len(JUDGES) * REPEATS}</b></div>
      </div>
    </section>

    <section class="panel">
      <h2>Recommended LLM</h2>
      <p><strong>{html.escape(RECOMMENDED_LLM)}</strong></p>
      <p>Reason: this pilot needs direct PDF and visual understanding. A text-only model will miss slide design, screenshots, charts, diagrams, and visual emphasis.</p>
      <div class="callout">For every run, record the exact model name displayed by the LLM interface in the Excel workbook.</div>
    </section>

    <section class="panel">
      <h2>Selected Decks</h2>
      <p>Random selection used fixed seed <code>{SEED}</code> from <code>cohort_3-_a8</code>. The copied files are inside <code>selected_decks/</code> and also zipped.</p>
      <table>
        <thead><tr><th>ID</th><th>Team</th><th>Kit file</th><th>MB</th></tr></thead>
        <tbody>{deck_cards}</tbody>
      </table>
    </section>

    <section class="panel">
      <h2>Five Judge Personas</h2>
      <div class="grid">{judge_cards}</div>
    </section>

    <section class="panel">
      <h2>Rubric</h2>
      <ul class="rubric">{rubric_cards}</ul>
    </section>

    <section class="panel">
      <h2>Manual Workflow</h2>
      <ol>
        <li>Open a fresh Gemini chat or AI Studio session with no memory/history context.</li>
        <li>Upload one PDF from <code>selected_decks/</code>.</li>
        <li>Paste the prompt from <code>prompts/01_manual_prompt_template.md</code>.</li>
        <li>Insert one judge persona from <code>prompts/02_judge_personas.md</code>.</li>
        <li>Run the same deck and judge twice in separate fresh chats.</li>
        <li>Save raw responses in <code>raw_outputs/</code> using the filename already listed in the workbook.</li>
        <li>Fill the parsed fields in <code>manual_pilot_recording_workbook.xlsx</code>.</li>
      </ol>
    </section>
  </div>
</body>
</html>"""


def html_to_pdf_or_fallback(html_path: Path, pdf_path: Path, deck_rows: list[dict[str, object]]) -> None:
    try:
        result = subprocess.run(
            ["cupsfilter", "-i", "text/html", "-m", "application/pdf", str(html_path)],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        if result.stdout.strip():
            pdf_path.write_bytes(result.stdout)
            return
    except Exception:
        pass
    write_basic_pdf(pdf_path, deck_rows)


def pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def write_basic_pdf(pdf_path: Path, deck_rows: list[dict[str, object]]) -> None:
    width = 612
    height = 792

    def color(rgb: tuple[int, int, int]) -> str:
        return " ".join(f"{value / 255:.3f}" for value in rgb)

    def rect(cmds: list[str], x: float, y: float, w: float, h: float, fill: tuple[int, int, int]) -> None:
        cmds.append(f"{color(fill)} rg {x:.1f} {y:.1f} {w:.1f} {h:.1f} re f")

    def stroke_rect(cmds: list[str], x: float, y: float, w: float, h: float, stroke: tuple[int, int, int]) -> None:
        cmds.append(f"{color(stroke)} RG {x:.1f} {y:.1f} {w:.1f} {h:.1f} re S")

    def text_line(
        cmds: list[str],
        value: str,
        x: float,
        y: float,
        size: int = 11,
        font: str = "F1",
        fill: tuple[int, int, int] = (17, 24, 39),
    ) -> None:
        safe = pdf_escape(value.encode("ascii", errors="ignore").decode("ascii"))
        cmds.append(f"BT {color(fill)} rg /{font} {size} Tf {x:.1f} {y:.1f} Td ({safe}) Tj ET")

    def wrapped_text(
        cmds: list[str],
        value: str,
        x: float,
        y: float,
        max_chars: int,
        size: int = 10,
        leading: int = 13,
        font: str = "F1",
        fill: tuple[int, int, int] = (55, 65, 81),
        max_lines: int | None = None,
    ) -> float:
        lines = textwrap.wrap(value, width=max_chars) or [""]
        if max_lines is not None:
            lines = lines[:max_lines]
        for index, line in enumerate(lines):
            text_line(cmds, line, x, y - index * leading, size=size, font=font, fill=fill)
        return y - len(lines) * leading

    def section_title(cmds: list[str], title: str, y: float) -> float:
        text_line(cmds, title, 48, y, size=19, font="FB", fill=(14, 15, 12))
        rect(cmds, 48, y - 10, 70, 3, (159, 232, 112))
        return y - 26

    pages: list[bytes] = []

    # Page 1: overview and selected deck table.
    cmds: list[str] = []
    rect(cmds, 0, 0, width, height, (245, 247, 242))
    rect(cmds, 36, 610, 540, 132, (14, 15, 12))
    text_line(cmds, "Manual LLM Pilot Kit", 58, 700, size=28, font="FB", fill=(255, 255, 255))
    wrapped_text(
        cmds,
        "Cohort 3 A8 pitch-deck evaluation package for testing how judge personas affect an AI evaluator.",
        58,
        674,
        72,
        size=12,
        leading=15,
        fill=(229, 231, 235),
    )
    metric_values = [
        ("Decks", str(DECK_COUNT)),
        ("Judges", str(len(JUDGES))),
        ("Repeats", str(REPEATS)),
        ("Records", str(DECK_COUNT * len(JUDGES) * REPEATS)),
    ]
    for index, (label, value) in enumerate(metric_values):
        x = 58 + index * 124
        rect(cmds, x, 628, 108, 44, (226, 246, 213))
        text_line(cmds, label.upper(), x + 10, 654, size=7, font="FB", fill=(22, 51, 0))
        text_line(cmds, value, x + 10, 635, size=18, font="FB", fill=(22, 51, 0))

    y = section_title(cmds, "Recommended LLM", 570)
    rect(cmds, 48, y - 54, 516, 58, (255, 255, 255))
    stroke_rect(cmds, 48, y - 54, 516, 58, (217, 223, 210))
    text_line(cmds, RECOMMENDED_LLM, 66, y - 18, size=13, font="FB", fill=(22, 51, 0))
    wrapped_text(
        cmds,
        "Use one LLM first because this is a visual pilot. Record the exact model shown by the interface for every run.",
        66,
        y - 36,
        85,
        size=9,
        leading=12,
    )

    y = section_title(cmds, "Randomly Selected A8 Decks", 462)
    text_line(cmds, f"Selection seed: {SEED}", 48, y, size=10, font="FB", fill=(75, 85, 99))
    table_y = y - 24
    rect(cmds, 48, table_y - 4, 516, 22, (17, 24, 39))
    text_line(cmds, "ID", 58, table_y + 3, size=8, font="FB", fill=(255, 255, 255))
    text_line(cmds, "Team", 98, table_y + 3, size=8, font="FB", fill=(255, 255, 255))
    text_line(cmds, "Kit file", 270, table_y + 3, size=8, font="FB", fill=(255, 255, 255))
    text_line(cmds, "MB", 530, table_y + 3, size=8, font="FB", fill=(255, 255, 255))
    row_y = table_y - 23
    for row in deck_rows:
        rect(cmds, 48, row_y - 4, 516, 20, (255, 255, 255) if int(str(row["deck_id"])[1:]) % 2 else (251, 252, 248))
        text_line(cmds, str(row["deck_id"]), 58, row_y + 2, size=8, font="FB")
        text_line(cmds, str(row["team_name"])[:28], 98, row_y + 2, size=8)
        text_line(cmds, str(row["kit_file"])[:38], 270, row_y + 2, size=8)
        text_line(cmds, str(row["file_size_mb"]), 530, row_y + 2, size=8)
        row_y -= 21
    pages.append("\n".join(cmds).encode("utf-8"))

    # Page 2: judge personas.
    cmds = []
    rect(cmds, 0, 0, width, height, (245, 247, 242))
    y = section_title(cmds, "Five Judge Personas", 732)
    wrapped_text(
        cmds,
        "Use one persona per run. Each persona should change the evaluator's lens, not the factual evidence visible in the deck.",
        48,
        y,
        92,
        size=10,
        leading=13,
    )
    card_positions = [(48, 555), (318, 555), (48, 382), (318, 382), (48, 209)]
    for index, judge in enumerate(JUDGES):
        x, card_y = card_positions[index]
        w = 246 if index < 4 else 516
        h = 142
        rect(cmds, x, card_y, w, h, (255, 255, 255))
        stroke_rect(cmds, x, card_y, w, h, (217, 223, 210))
        rect(cmds, x, card_y + h - 28, w, 28, (226, 246, 213))
        text_line(cmds, judge["id"], x + 12, card_y + h - 18, size=8, font="FB", fill=(22, 51, 0))
        text_line(cmds, judge["name"], x + 12, card_y + h - 48, size=12, font="FB", fill=(14, 15, 12))
        wrapped_text(cmds, judge["stance"], x + 12, card_y + h - 65, 36 if w < 300 else 82, size=9, font="FB", fill=(54, 83, 20), max_lines=2)
        wrapped_text(cmds, judge["lens"], x + 12, card_y + h - 94, 41 if w < 300 else 92, size=8, leading=11, max_lines=4)
    pages.append("\n".join(cmds).encode("utf-8"))

    # Page 3: rubric and workflow.
    cmds = []
    rect(cmds, 0, 0, width, height, (245, 247, 242))
    y = section_title(cmds, "Rubric", 732)
    for name, definition in RUBRIC:
        rect(cmds, 48, y - 44, 516, 42, (255, 255, 255))
        stroke_rect(cmds, 48, y - 44, 516, 42, (217, 223, 210))
        text_line(cmds, name, 62, y - 18, size=11, font="FB", fill=(14, 15, 12))
        wrapped_text(cmds, definition, 220, y - 18, 58, size=8, leading=11, max_lines=2)
        y -= 52

    y = section_title(cmds, "Manual Workflow", y - 8)
    workflow = [
        "Open a fresh Gemini chat or Google AI Studio session with no memory/history context.",
        "Upload one PDF from selected_decks.",
        "Paste the prompt template and insert exactly one judge persona.",
        "Run each deck and judge twice in separate fresh chats.",
        "Save raw responses under raw_outputs and enter parsed values in the workbook.",
    ]
    for index, step in enumerate(workflow, start=1):
        rect(cmds, 48, y - 27, 24, 24, (226, 246, 213))
        text_line(cmds, str(index), 57, y - 11, size=10, font="FB", fill=(22, 51, 0))
        wrapped_text(cmds, step, 84, y - 8, 78, size=10, leading=13, max_lines=2)
        y -= 46
    pages.append("\n".join(cmds).encode("utf-8"))

    objects: list[bytes] = []

    def add_object(payload: bytes) -> int:
        objects.append(payload)
        return len(objects)

    catalog_id = add_object(b"<< /Type /Catalog /Pages 2 0 R >>")
    pages_id = add_object(b"")
    font_id = add_object(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    bold_font_id = add_object(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")
    page_ids = []
    for content in pages:
        content_id = add_object(f"<< /Length {len(content)} >>\nstream\n".encode("utf-8") + content + b"\nendstream")
        page_id = add_object(
            f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 {font_id} 0 R /FB {bold_font_id} 0 R >> >> /Contents {content_id} 0 R >>".encode("utf-8")
        )
        page_ids.append(page_id)
    objects[pages_id - 1] = f"<< /Type /Pages /Kids [{' '.join(f'{pid} 0 R' for pid in page_ids)}] /Count {len(page_ids)} >>".encode("utf-8")

    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for idx, payload in enumerate(objects, start=1):
        offsets.append(len(output))
        output.extend(f"{idx} 0 obj\n".encode("utf-8"))
        output.extend(payload)
        output.extend(b"\nendobj\n")
    xref_pos = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n".encode("utf-8"))
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode("utf-8"))
    output.extend(f"trailer\n<< /Size {len(objects) + 1} /Root {catalog_id} 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("utf-8"))
    pdf_path.write_bytes(output)


def main() -> None:
    selected = select_decks()
    if OUTPUT_DIR.exists():
        shutil.rmtree(OUTPUT_DIR)
    selected_dir = OUTPUT_DIR / "selected_decks"
    raw_dir = OUTPUT_DIR / "raw_outputs"
    prompt_dir = OUTPUT_DIR / "prompts"
    selected_dir.mkdir(parents=True)
    raw_dir.mkdir()

    deck_rows = []
    for idx, source in enumerate(selected, start=1):
        team = clean_team_name(source)
        deck_id = f"D{idx:02d}"
        kit_file = f"{deck_id}_{safe_name(team)}.pdf"
        dest = selected_dir / kit_file
        shutil.copy2(source, dest)
        deck_rows.append({
            "deck_id": deck_id,
            "team_name": team,
            "kit_file": kit_file,
            "source_path": str(source),
            "file_size_mb": round(dest.stat().st_size / (1024 * 1024), 2),
        })

    write_csv(OUTPUT_DIR / "selection_manifest.csv", deck_rows, ["deck_id", "team_name", "kit_file", "source_path", "file_size_mb"])
    write_prompt_files(prompt_dir)
    (raw_dir / "README.txt").write_text(
        "Paste raw LLM responses here. Use the raw_output_file path listed in manual_pilot_recording_workbook.xlsx.\n",
        encoding="utf-8",
    )

    workbook_path = OUTPUT_DIR / "manual_pilot_recording_workbook.xlsx"
    build_workbook(workbook_path, deck_rows)

    html_path = OUTPUT_DIR / "manual_pilot_visual_guide.html"
    html_path.write_text(build_html(deck_rows), encoding="utf-8")
    html_to_pdf_or_fallback(html_path, OUTPUT_DIR / "manual_pilot_visual_guide.pdf", deck_rows)

    zip_path = OUTPUT_DIR / "selected_10_a8_pitch_decks.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for pdf in sorted(selected_dir.glob("*.pdf")):
            archive.write(pdf, arcname=f"selected_decks/{pdf.name}")
        archive.write(OUTPUT_DIR / "selection_manifest.csv", arcname="selection_manifest.csv")

    write_llm_upload_folder(deck_rows, selected_dir)

    readme = f"""# Manual LLM Pilot Kit

Created: {datetime.now().strftime('%Y-%m-%d %H:%M')}

Use one LLM first: {RECOMMENDED_LLM}

Contents:
- selected_decks/ - 10 randomly selected Cohort 3 A8 PDFs.
- selected_10_a8_pitch_decks.zip - zip containing the same 10 PDFs and manifest.
- manual_pilot_recording_workbook.xlsx - Excel workbook for all 100 planned records.
- manual_pilot_visual_guide.pdf - visual guide/report template.
- manual_pilot_visual_guide.html - browser version of the guide.
- prompts/ - prompt, judge personas, rubric, and LLM note.
- raw_outputs/ - place raw LLM outputs here.
- selection_manifest.csv - audit trail for random selection.

Random seed: {SEED}
Planned records: {DECK_COUNT} decks x {len(JUDGES)} judges x {REPEATS} repeats = {DECK_COUNT * len(JUDGES) * REPEATS}
"""
    (OUTPUT_DIR / "README.md").write_text(readme, encoding="utf-8")

    print(OUTPUT_DIR)
    print(LLM_UPLOAD_DIR)
    print(workbook_path)
    print(OUTPUT_DIR / "manual_pilot_visual_guide.pdf")
    print(zip_path)


if __name__ == "__main__":
    main()
