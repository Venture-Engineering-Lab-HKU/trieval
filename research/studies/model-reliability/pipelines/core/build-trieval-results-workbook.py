#!/usr/bin/env python3
from __future__ import annotations

import csv
import hashlib
import json
import math
import sys
from collections import defaultdict
from copy import copy
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.formatting.rule import ColorScaleRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "outputs" / "trieval-results" / "trieval-results-and-evidence.xlsx"
INVENTORY_CSV = ROOT / "output" / "csv" / "trieval-reproducibility-inventory.csv"
EXPERIMENT_ROOT = ROOT / "reports" / "trieval-experiment"
ANALYSIS_PATH = EXPERIMENT_ROOT / "final-analysis" / "analysis.json"
EXPLANATORY_PATH = EXPERIMENT_ROOT / "final-analysis" / "explanatory-effects.json"
MANIFEST_PATH = EXPERIMENT_ROOT / "deck-manifest.json"
VARIANT_MANIFEST_PATH = EXPERIMENT_ROOT / "pdf-variants" / "variant-manifest.json"
VALIDATION_PATH = EXPERIMENT_ROOT / "final-report" / "validation.json"

RUNS = [
    ("Gemini baseline", "Five-model baseline", "full-baseline/gemini/shared-7deck-baseline"),
    ("GPT baseline", "Five-model baseline", "full-baseline/openai/shared-7deck-baseline"),
    ("Claude baseline", "Five-model baseline", "full-baseline/anthropic/shared-7deck-baseline"),
    ("DeepSeek baseline", "Five-model baseline", "full-baseline/deepseek/shared-7deck-baseline"),
    ("Inkling baseline", "Five-model baseline", "full-baseline/tinker/shared-7deck-baseline"),
    ("Gemini prompt screen", "Gemini prompt screen", "full-prompt/gemini-7deck-5prompt"),
    ("Gemini persona screen", "Gemini persona screen", "full-persona/gemini-7deck-persona-screen"),
    ("Gemini memory", "Gemini memory", "memory/gemini-5deck-sequences"),
    ("GPT prompt confirmation", "Cross-model confirmations", "cross-model/openai-prompt/plain-vs-engineered"),
    ("GPT persona confirmation", "Cross-model confirmations", "cross-model/openai-persona/risk-pair"),
    ("Claude prompt confirmation", "Cross-model confirmations", "cross-model/anthropic-prompt/plain-vs-engineered"),
    ("Claude persona confirmation", "Cross-model confirmations", "cross-model/anthropic-persona/risk-pair"),
    ("DeepSeek prompt confirmation", "Cross-model confirmations", "cross-model/deepseek-prompt/plain-vs-engineered"),
    ("DeepSeek persona confirmation", "Cross-model confirmations", "cross-model/deepseek-persona/risk-pair"),
    ("Inkling prompt confirmation", "Cross-model confirmations", "cross-model/tinker-prompt/plain-vs-engineered"),
    ("Inkling persona confirmation", "Cross-model confirmations", "cross-model/tinker-persona/risk-pair"),
    ("Gemini representation smoke", "PDF representation", "pdf-representation/gemini/one-deck-smoke"),
    ("GPT representation screen", "PDF representation", "pdf-representation/openai/two-deck-screen"),
    ("Claude representation screen", "PDF representation", "pdf-representation/anthropic/two-deck-screen"),
    ("Inkling representation screen", "PDF representation", "pdf-representation/tinker/two-deck-screen"),
    ("Claude Opus ceiling", "Claude ceiling", "claude-ceiling/opus-vs-sonnet-two-deck"),
    ("Traction counterfactual", "Traction counterfactual", "counterfactual/gpt-snappink-traction"),
    ("Rubric independence", "Rubric independence", "rubric-independence/gpt-two-deck"),
]

MODULE_ORDER = [
    "Five-model baseline",
    "Gemini prompt screen",
    "Gemini persona screen",
    "Gemini memory",
    "Cross-model confirmations",
    "PDF representation",
    "Claude ceiling",
    "Traction counterfactual",
    "Rubric independence",
]

NAVY = "10213F"
BLUE = "2563EB"
TEAL = "0D9488"
ORANGE = "F59E0B"
PINK = "DB2777"
PURPLE = "7C3AED"
CORAL = "EF6A5B"
PALE_BLUE = "EAF2FF"
PALE_TEAL = "E8F7F4"
PALE_ORANGE = "FFF8E8"
PALE_RED = "FFF0EE"
PALE_GRAY = "F5F8FB"
MID_GRAY = "DCE5EE"
TEXT = "18212F"
MUTED = "5F6F86"
WHITE = "FFFFFF"

THIN_GRAY = Side(style="thin", color=MID_GRAY)
MEDIUM_NAVY = Side(style="medium", color=NAVY)


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def safe_excel_string(value: Any, max_length: int = 32700) -> Any:
    if value is None or isinstance(value, (int, float, bool, datetime)):
        return value
    text = str(value).replace("\x00", "")
    if text.startswith(("=", "+", "@")):
        text = "'" + text
    return text[:max_length]


def parse_datetime(value: Any) -> Any:
    if not value or not isinstance(value, str):
        return value
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(tzinfo=None)
    except ValueError:
        return value


def as_float(value: Any, digits: int | None = None) -> Any:
    if value is None:
        return None
    result = float(value)
    return round(result, digits) if digits is not None else result


def add_sheet_title(ws, title: str, subtitle: str, end_col: int) -> None:
    ws.sheet_view.showGridLines = False
    ws.merge_cells(start_row=1, start_column=1, end_row=2, end_column=end_col)
    cell = ws.cell(1, 1, title)
    cell.font = Font(name="Aptos Display", size=22, bold=True, color=WHITE)
    cell.fill = PatternFill("solid", fgColor=NAVY)
    cell.alignment = Alignment(vertical="center", horizontal="left")
    for row in ws.iter_rows(min_row=1, max_row=2, min_col=1, max_col=end_col):
        for item in row:
            item.fill = PatternFill("solid", fgColor=NAVY)
    ws.row_dimensions[1].height = 26
    ws.row_dimensions[2].height = 18
    ws.merge_cells(start_row=3, start_column=1, end_row=3, end_column=end_col)
    sub = ws.cell(3, 1, subtitle)
    sub.font = Font(name="Aptos", size=10, color=MUTED, italic=True)
    sub.alignment = Alignment(wrap_text=True, vertical="center")
    ws.row_dimensions[3].height = 28


def style_header(row: Iterable, fill: str = NAVY) -> None:
    for cell in row:
        cell.fill = PatternFill("solid", fgColor=fill)
        cell.font = Font(name="Aptos", size=10, bold=True, color=WHITE)
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        cell.border = Border(bottom=MEDIUM_NAVY)


def style_body(ws, min_row: int, max_row: int, min_col: int, max_col: int, wrap_cols: set[int] | None = None) -> None:
    wrap_cols = wrap_cols or set()
    for row_index in range(min_row, max_row + 1):
        fill = PatternFill("solid", fgColor=PALE_GRAY if row_index % 2 == 0 else WHITE)
        for col_index in range(min_col, max_col + 1):
            cell = ws.cell(row_index, col_index)
            cell.fill = fill
            cell.font = Font(name="Aptos", size=9, color=TEXT)
            cell.alignment = Alignment(
                vertical="top",
                wrap_text=col_index in wrap_cols,
                horizontal="right" if isinstance(cell.value, (int, float)) else "left",
            )
            cell.border = Border(bottom=THIN_GRAY)


def add_table(
    ws,
    name: str,
    start_row: int,
    start_col: int,
    headers: list[str],
    rows: list[list[Any]],
    widths: list[float] | None = None,
    wrap_cols: set[int] | None = None,
) -> tuple[int, int]:
    for col_offset, header in enumerate(headers):
        ws.cell(start_row, start_col + col_offset, header)
    style_header(ws[start_row][start_col - 1:start_col - 1 + len(headers)])
    for row_offset, values in enumerate(rows, start=1):
        for col_offset, value in enumerate(values):
            ws.cell(start_row + row_offset, start_col + col_offset, safe_excel_string(value))
    end_row = start_row + len(rows)
    end_col = start_col + len(headers) - 1
    if rows:
        style_body(ws, start_row + 1, end_row, start_col, end_col, wrap_cols)
        ref = f"{get_column_letter(start_col)}{start_row}:{get_column_letter(end_col)}{end_row}"
        table = Table(displayName=name, ref=ref)
        table.tableStyleInfo = TableStyleInfo(
            name="TableStyleMedium2",
            showFirstColumn=False,
            showLastColumn=False,
            showRowStripes=True,
            showColumnStripes=False,
        )
        ws.add_table(table)
    if widths:
        for offset, width in enumerate(widths):
            ws.column_dimensions[get_column_letter(start_col + offset)].width = width
    return end_row, end_col


def apply_number_format(ws, row_start: int, row_end: int, columns: dict[int, str]) -> None:
    for col, number_format in columns.items():
        for row in range(row_start, row_end + 1):
            ws.cell(row, col).number_format = number_format


def add_section_label(ws, row: int, text: str, start_col: int, end_col: int, fill: str = BLUE) -> None:
    ws.merge_cells(start_row=row, start_column=start_col, end_row=row, end_column=end_col)
    cell = ws.cell(row, start_col, text)
    cell.fill = PatternFill("solid", fgColor=fill)
    cell.font = Font(name="Aptos Display", size=13, bold=True, color=WHITE)
    cell.alignment = Alignment(vertical="center")
    for col in range(start_col, end_col + 1):
        ws.cell(row, col).fill = PatternFill("solid", fgColor=fill)
    ws.row_dimensions[row].height = 24


def summarize_attempts() -> tuple[dict[str, dict[str, float]], list[dict[str, Any]], list[dict[str, Any]]]:
    module_rows: dict[str, list[dict[str, Any]]] = defaultdict(list)
    raw_rows: list[dict[str, Any]] = []
    latest_rows: list[dict[str, Any]] = []

    for run_label, module, relative_dir in RUNS:
        results_path = EXPERIMENT_ROOT / relative_dir / "results.jsonl"
        attempts = load_jsonl(results_path)
        attempt_counts: dict[str, int] = defaultdict(int)
        total_counts: dict[str, int] = defaultdict(int)
        for row in attempts:
            total_counts[row.get("condition_id", "")] += 1
        latest: dict[str, dict[str, Any]] = {}
        for row in attempts:
            condition_id = row.get("condition_id", "")
            attempt_counts[condition_id] += 1
            wide = flatten_attempt(
                row,
                module=module,
                run_label=run_label,
                attempt_number=attempt_counts[condition_id],
                is_latest=attempt_counts[condition_id] == total_counts[condition_id],
                source_path=str(results_path.relative_to(ROOT)),
            )
            raw_rows.append(wide)
            latest[condition_id] = wide
            module_rows[module].append(row)
        latest_rows.extend(latest.values())

    summary: dict[str, dict[str, float]] = {}
    for module in MODULE_ORDER:
        attempts = module_rows[module]
        latest: dict[tuple[str, str], dict[str, Any]] = {}
        run_by_condition: dict[int, str] = {}
        for run_label, run_module, relative_dir in RUNS:
            if run_module != module:
                continue
            for row in load_jsonl(EXPERIMENT_ROOT / relative_dir / "results.jsonl"):
                latest[(run_label, row.get("condition_id", ""))] = row
                run_by_condition[id(row)] = run_label
        conditions = list(latest.values())
        summary[module] = {
            "planned": len(conditions),
            "successful": sum(bool(row.get("ok")) for row in conditions),
            "failed": sum(not bool(row.get("ok")) for row in conditions),
            "attempts": len(attempts),
            "cost": round(sum(float(row.get("cost_usd") or 0) for row in attempts), 6),
            "input_tokens": sum(int((row.get("usage") or {}).get("input_tokens") or 0) for row in attempts),
            "output_tokens": sum(int((row.get("usage") or {}).get("output_tokens") or 0) for row in attempts),
            "reasoning_tokens": sum(int((row.get("usage") or {}).get("reasoning_tokens") or 0) for row in attempts),
        }
    return summary, raw_rows, latest_rows


RUBRIC_IDS = [
    "investor_readiness",
    "evidence_traction",
    "narrative_emotion",
    "risk_execution",
    "visual_deck_quality",
]


def flatten_attempt(
    row: dict[str, Any],
    module: str,
    run_label: str,
    attempt_number: int,
    is_latest: bool,
    source_path: str,
) -> dict[str, Any]:
    config = row.get("config") or {}
    usage = row.get("usage") or {}
    result = row.get("result") or {}
    rubrics = result.get("rubrics") or {}
    raw_output = str(row.get("raw_output") or "")
    flattened: dict[str, Any] = {
        "module": module,
        "run_label": run_label,
        "attempt_number": attempt_number,
        "is_latest": is_latest,
        "condition_id": row.get("condition_id"),
        "completed_at": parse_datetime(row.get("completed_at")),
        "ok": bool(row.get("ok")),
        "terminal": row.get("terminal"),
        "error": row.get("error"),
        "elapsed_seconds": round(float(row.get("elapsed_ms") or 0) / 1000, 3) if row.get("elapsed_ms") is not None else None,
        "cost_usd": row.get("cost_usd"),
        "input_tokens": usage.get("input_tokens"),
        "output_tokens": usage.get("output_tokens"),
        "visible_output_tokens": usage.get("visible_output_tokens"),
        "reasoning_tokens": usage.get("reasoning_tokens"),
        "config_id": config.get("config_id"),
        "provider": config.get("provider"),
        "model": config.get("model"),
        "reasoning_effort": config.get("reasoning_effort"),
        "deck_id": config.get("deck_id"),
        "team_name": config.get("team_name"),
        "representation": config.get("representation"),
        "judge_type": config.get("judge_type"),
        "prompt_variant": config.get("prompt_variant"),
        "persona_variant": config.get("persona_variant"),
        "persona_attribute": config.get("persona_attribute"),
        "persona_direction": config.get("persona_direction"),
        "memory_mode": config.get("memory_mode"),
        "sequence_order": config.get("sequence_order"),
        "sequence_position": config.get("sequence_position"),
        "repeat": config.get("repeat"),
        "prior_deck_ids": " | ".join(config.get("prior_deck_ids") or []),
        "overall_score": result.get("overall_score"),
        "reported_overall_score": result.get("reported_overall_score"),
        "recommendation": result.get("recommendation"),
        "confidence": result.get("confidence"),
        "response_metadata": json.dumps(row.get("response_metadata"), ensure_ascii=False, separators=(",", ":")) if row.get("response_metadata") is not None else None,
        "raw_output": raw_output[:32700],
        "raw_output_truncated": len(raw_output) > 32700,
        "source_path": source_path,
    }
    for rubric_id in RUBRIC_IDS:
        rubric = rubrics.get(rubric_id) or {}
        flattened[f"{rubric_id}_score"] = rubric.get("score")
        flattened[f"{rubric_id}_evidence"] = rubric.get("evidence")
        flattened[f"{rubric_id}_rationale"] = rubric.get("rationale")
    return flattened


def write_rows(ws, headers: list[str], records: list[dict[str, Any]], freeze: str = "A2") -> None:
    for col, header in enumerate(headers, 1):
        ws.cell(1, col, header)
    style_header(ws[1])
    for row_index, record in enumerate(records, 2):
        for col_index, header in enumerate(headers, 1):
            value = record.get(header)
            ws.cell(row_index, col_index, safe_excel_string(value))
    ws.freeze_panes = freeze
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{len(records) + 1}"
    ws.sheet_view.showGridLines = False
    ws.row_dimensions[1].height = 32
    for col_index, header in enumerate(headers, 1):
        if header in {"condition_id", "error", "response_metadata", "source_path", "raw_output"} or header.endswith(("_evidence", "_rationale")):
            width = 36 if header != "raw_output" else 55
        elif header in {"module", "run_label", "team_name", "prior_deck_ids"}:
            width = 24
        elif header in {"completed_at"}:
            width = 20
        else:
            width = max(11, min(20, len(header) + 2))
        ws.column_dimensions[get_column_letter(col_index)].width = width
    for row in ws.iter_rows(min_row=2, max_row=len(records) + 1):
        for cell in row:
            cell.font = Font(name="Aptos", size=8, color=TEXT)
            cell.alignment = Alignment(vertical="top", wrap_text=False)
        row[5].number_format = "yyyy-mm-dd hh:mm:ss"
    if records:
        ws.conditional_formatting.add(
            f"G2:G{len(records) + 1}",
            FormulaRule(formula=["G2=FALSE"], fill=PatternFill("solid", fgColor=PALE_RED)),
        )


def convert_inventory_value(value: str, value_type: str) -> Any:
    if value_type == "number":
        try:
            numeric = float(value)
            return int(numeric) if numeric.is_integer() else numeric
        except ValueError:
            return value
    if value_type == "boolean":
        return value.lower() == "true"
    if value_type == "null":
        return None
    return value


def split_inventory_row(row: dict[str, str]) -> list[dict[str, Any]]:
    value = row["value"]
    if len(value) <= 32700:
        result = dict(row)
        result["value"] = convert_inventory_value(value, row["value_type"])
        return [result]
    chunks = [value[index:index + 32000] for index in range(0, len(value), 32000)]
    results = []
    for index, chunk in enumerate(chunks, 1):
        result = dict(row)
        result["field_path"] = f"{row['field_path']}.__chunk_{index}_of_{len(chunks)}"
        result["value"] = chunk
        result["value_type"] = "string_chunk"
        result["notes"] = (row.get("notes") or "") + " Excel cell-limit split; concatenate chunks in order."
        results.append(result)
    return results


def build_workbook() -> Workbook:
    analysis = load_json(ANALYSIS_PATH)
    explanatory = load_json(EXPLANATORY_PATH)
    manifest = load_json(MANIFEST_PATH)
    variants = load_json(VARIANT_MANIFEST_PATH)
    validation = load_json(VALIDATION_PATH)
    module_summary, raw_attempts, latest_results = summarize_attempts()

    wb = Workbook()
    wb.remove(wb.active)
    wb.properties.creator = "TriEval"
    wb.properties.title = "TriEval Results and Evidence Workbook"
    wb.properties.subject = "Conclusion-to-evidence audit workbook for pitch-deck scoring experiments"
    wb.calculation.fullCalcOnLoad = True
    wb.calculation.forceFullCalc = True
    wb.calculation.calcMode = "auto"

    executive = wb.create_sheet("Executive Summary")
    readme = wb.create_sheet("Read Me")
    modules_ws = wb.create_sheet("Module Summary")
    models_ws = wb.create_sheet("Model Results")
    prompts_ws = wb.create_sheet("Prompt Results")
    personas_ws = wb.create_sheet("Persona Results")
    reps_ws = wb.create_sheet("Representation Results")
    experiments_ws = wb.create_sheet("Other Experiments")
    sensitivity_ws = wb.create_sheet("Sensitivity")
    definitions_ws = wb.create_sheet("Definitions")
    prompt_text_ws = wb.create_sheet("Prompt Text")
    latest_ws = wb.create_sheet("Latest Results")
    raw_ws = wb.create_sheet("Raw Attempts")
    inventory_ws = wb.create_sheet("Full Inventory")

    build_module_sheet(modules_ws, module_summary)
    build_model_sheet(models_ws, analysis)
    build_prompt_results_sheet(prompts_ws, analysis)
    build_persona_sheet(personas_ws, analysis, manifest)
    build_representation_sheet(reps_ws, analysis)
    build_other_experiments_sheet(experiments_ws, analysis)
    build_sensitivity_sheet(sensitivity_ws, explanatory)
    build_definitions_sheet(definitions_ws, analysis)
    build_prompt_text_sheet(prompt_text_ws)
    build_readme_sheet(readme, validation)
    build_executive_sheet(executive, analysis, explanatory)

    attempt_headers = list(raw_attempts[0].keys())
    write_rows(latest_ws, attempt_headers, latest_results)
    latest_ws.title = "Latest Results"
    latest_table = Table(displayName="LatestResultsTable", ref=f"A1:{get_column_letter(len(attempt_headers))}{len(latest_results) + 1}")
    latest_table.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True, showColumnStripes=False)
    latest_ws.add_table(latest_table)

    write_rows(raw_ws, attempt_headers, raw_attempts)
    raw_table = Table(displayName="RawAttemptsTable", ref=f"A1:{get_column_letter(len(attempt_headers))}{len(raw_attempts) + 1}")
    raw_table.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True, showColumnStripes=False)
    raw_ws.add_table(raw_table)

    inventory_records: list[dict[str, Any]] = []
    with INVENTORY_CSV.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            inventory_records.extend(split_inventory_row(row))
    inventory_headers = ["section", "record_type", "record_id", "field_path", "value", "value_type", "unit", "source_path", "notes"]
    write_rows(inventory_ws, inventory_headers, inventory_records)
    inventory_ws.column_dimensions["A"].width = 24
    inventory_ws.column_dimensions["B"].width = 22
    inventory_ws.column_dimensions["C"].width = 38
    inventory_ws.column_dimensions["D"].width = 46
    inventory_ws.column_dimensions["E"].width = 70
    inventory_ws.column_dimensions["H"].width = 58
    inventory_ws.column_dimensions["I"].width = 48

    wb.active = wb.sheetnames.index("Executive Summary")
    return wb


def build_module_sheet(ws, summary: dict[str, dict[str, float]]) -> None:
    add_sheet_title(ws, "Module Summary", "Exact report-specific condition, attempt, token, and cost reconciliation.", 9)
    headers = ["Module", "Planned", "Successful", "Failed", "Attempts", "Cost (USD)", "Input tokens", "Output tokens", "Reasoning tokens"]
    rows = []
    for module in MODULE_ORDER:
        item = summary[module]
        rows.append([module, item["planned"], item["successful"], item["failed"], item["attempts"], item["cost"], item["input_tokens"], item["output_tokens"], item["reasoning_tokens"]])
    start_row = 5
    end_row, _ = add_table(ws, "ModuleSummaryTable", start_row, 1, headers, rows, [27, 12, 12, 10, 12, 14, 16, 16, 16])
    total_row = end_row + 1
    ws.cell(total_row, 1, "Total")
    for col in range(2, 10):
        ws.cell(total_row, col, f"=SUM({get_column_letter(col)}{start_row + 1}:{get_column_letter(col)}{end_row})")
    for cell in ws[total_row]:
        cell.font = Font(name="Aptos", size=10, bold=True, color=NAVY)
        cell.fill = PatternFill("solid", fgColor=PALE_BLUE)
        cell.border = Border(top=MEDIUM_NAVY, bottom=MEDIUM_NAVY)
    apply_number_format(ws, start_row + 1, total_row, {2: "#,##0", 3: "#,##0", 4: "#,##0", 5: "#,##0", 6: '"$"#,##0.000000', 7: "#,##0", 8: "#,##0", 9: "#,##0"})
    ws.freeze_panes = "A6"
    ws.auto_filter.ref = f"A{start_row}:I{end_row}"
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1


def build_model_sheet(ws, analysis: dict[str, Any]) -> None:
    add_sheet_title(ws, "Model Results", "Shared seven-deck baseline. Mean score is calibration, not investor accuracy.", 22)
    headers = [
        "Model", "Config ID", "Planned", "Completed", "Attempts", "First-pass success %", "Mean score", "Median", "Score SD",
        "CI lower", "CI upper", "Deck range", "Between-deck SD", "Judge range", "Repeat SD", "Worst repeat range",
        "Repeat decision agreement %", "Rubric-profile SD", "Cost (USD)", "Mean latency sec", "Spearman vs consensus", "Mean offset vs consensus",
    ]
    rows = []
    for item in analysis["model_baseline"]["models"]:
        rows.append([
            item["model"], item["config_id"], item["planned_conditions"], item["completed_conditions"], item["total_attempts"],
            item["first_pass_success_rate_pct"] / 100, item["mean_score"], item["median_score"], item["score_sd"],
            item["deck_clustered_mean_ci95"]["lower"], item["deck_clustered_mean_ci95"]["upper"], item["deck_mean_range"],
            item["between_deck_sd"], item["judge_mean_range"], item["mean_within_cell_repeat_sd"], item["worst_within_cell_repeat_range"],
            item["unanimous_repeat_decision_rate_pct"] / 100, item["mean_within_evaluation_rubric_sd"], item["cost_usd_including_retries"],
            item["mean_latency_seconds"], item["deck_rank_spearman_vs_consensus"], item["mean_offset_vs_consensus"],
        ])
    end_row, _ = add_table(ws, "ModelResultsTable", 5, 1, headers, rows, [24, 24] + [12] * 20)
    apply_number_format(ws, 6, end_row, {6: "0.0%", 7: "0.00", 8: "0.00", 9: "0.00", 10: "0.00", 11: "0.00", 12: "0.00", 13: "0.00", 14: "0.00", 15: "0.00", 16: "0.00", 17: "0.0%", 18: "0.00", 19: '"$"#,##0.000000', 20: "0.00", 21: "0.000", 22: "0.00"})
    ws.conditional_formatting.add(f"G6:G{end_row}", ColorScaleRule(start_type="min", start_color="FEE2E2", mid_type="percentile", mid_value=50, mid_color="FEF3C7", end_type="max", end_color="DCFCE7"))
    ws.conditional_formatting.add(f"O6:O{end_row}", ColorScaleRule(start_type="min", start_color="DCFCE7", mid_type="percentile", mid_value=50, mid_color="FEF3C7", end_type="max", end_color="FEE2E2"))
    ws.freeze_panes = "C6"
    ws.page_setup.orientation = "landscape"


def build_prompt_results_sheet(ws, analysis: dict[str, Any]) -> None:
    add_sheet_title(ws, "Prompt Results", "Five Gemini prompt formulations across seven decks and three repeats.", 9)
    prompt_definitions = {
        "p1_plain": ("Plain English", "Review the deck and assign a fair score for every rubric using only the supplied information."),
        "p2_anchored": ("Anchored", "Use 0-24 absent, 25-49 weak, 50-64 adequate, 65-79 strong, 80-100 exceptional; missing evidence below 50."),
        "p3_structured": ("Structured", "Score rubrics separately, distinguish claims from evidence, penalize omissions, calculate equal-weight mean."),
        "p4_evidence_first": ("Evidence first", "Identify strongest visible evidence and most important missing evidence before scoring."),
        "p5_engineered": ("Engineered with self-check", "Inventory evidence, distinguish claims from proof, identify omissions, score, and self-check consistency."),
    }
    headers = ["Prompt ID", "Label", "Instruction", "Completed", "Mean score", "Between-deck SD", "Mean repeat SD", "Worst repeat range", "Interpretation"]
    rows = []
    for item in analysis["prompt_complexity"]["summaries"]:
        label, instruction = prompt_definitions[item["prompt_variant"]]
        interpretation = "Most stable" if item["prompt_variant"] == "p5_engineered" else "Comparison prompt"
        rows.append([item["prompt_variant"], label, instruction, item["completed_conditions"], item["mean_score"], item["between_deck_sd"], item["mean_within_deck_repeat_sd"], item["worst_within_deck_repeat_range"], interpretation])
    end_row, _ = add_table(ws, "PromptResultsTable", 5, 1, headers, rows, [18, 26, 64, 12, 14, 18, 16, 18, 20], {3})
    apply_number_format(ws, 6, end_row, {4: "#,##0", 5: "0.00", 6: "0.00", 7: "0.00", 8: "0.00"})
    ws.conditional_formatting.add(f"G6:G{end_row}", ColorScaleRule(start_type="min", start_color="DCFCE7", mid_type="percentile", mid_value=50, mid_color="FEF3C7", end_type="max", end_color="FEE2E2"))
    for row in range(6, end_row + 1):
        ws.row_dimensions[row].height = 42
    ws.freeze_panes = "A6"


def build_persona_sheet(ws, analysis: dict[str, Any], manifest: dict[str, Any]) -> None:
    add_sheet_title(ws, "Persona Results", "Paired high-minus-low contrasts across the seven-deck Gemini persona screen.", 16)
    deck_ids = [deck["id"] for deck in manifest["decks"]]
    headers = ["Attribute", "Contrast", "Decks", "Mean delta", "Mean absolute delta", "Direction consistency %", "CI lower", "CI upper", "Interpretation"] + deck_ids
    rows = []
    for item in analysis["persona_screen"]:
        rows.append([
            item["attribute"], item["contrast"], item["deck_count"], item["mean_delta"], item["mean_absolute_delta"], item["direction_consistency_pct"] / 100,
            item["ci95_mean_delta"]["lower"], item["ci95_mean_delta"]["upper"], item["interpretation"],
            *[item["deck_deltas"][deck_id] for deck_id in deck_ids],
        ])
    end_row, _ = add_table(ws, "PersonaResultsTable", 5, 1, headers, rows, [20, 48, 9, 13, 18, 20, 12, 12, 38] + [16] * len(deck_ids), {2, 9})
    apply_number_format(ws, 6, end_row, {3: "#,##0", 4: "+0.00;-0.00;0.00", 5: "0.00", 6: "0.0%", 7: "+0.00;-0.00;0.00", 8: "+0.00;-0.00;0.00", **{col: "+0.00;-0.00;0.00" for col in range(10, 10 + len(deck_ids))}})
    ws.conditional_formatting.add(f"D6:D{end_row}", ColorScaleRule(start_type="min", start_color="FECACA", mid_type="num", mid_value=0, mid_color="FFFFFF", end_type="max", end_color="BBF7D0"))
    for row in range(6, end_row + 1):
        if ws.cell(row, 1).value == "risk_aversion":
            for cell in ws[row]:
                cell.fill = PatternFill("solid", fgColor=PALE_TEAL)
                cell.font = Font(name="Aptos", size=9, bold=True, color=NAVY)
    ws.freeze_panes = "C6"
    ws.page_setup.orientation = "landscape"


def build_representation_sheet(ws, analysis: dict[str, Any]) -> None:
    add_sheet_title(ws, "Representation Results", "Original PDF, layout text, linear text, and visuals-without-readable-text comparisons.", 10)
    headers = ["Provider", "Scope", "Representation", "Conditions", "Mean score", "Delta vs original", "Absolute delta", "CI lower", "CI upper", "Provider module cost (USD)"]
    rows = []
    for provider in analysis["pdf_representation"]:
        for variant in provider["variants"]:
            rows.append([
                provider["provider"], provider["scope"], variant["representation"], variant["completed_conditions"], variant["mean_score"],
                variant["mean_delta_vs_original"], variant["mean_absolute_delta_vs_original"], variant["ci95_mean_delta_vs_original"]["lower"],
                variant["ci95_mean_delta_vs_original"]["upper"], provider["cost_usd"],
            ])
    end_row, _ = add_table(ws, "RepresentationResultsTable", 5, 1, headers, rows, [25, 40, 20, 12, 14, 18, 16, 12, 12, 22], {2})
    apply_number_format(ws, 6, end_row, {4: "#,##0", 5: "0.00", 6: "+0.00;-0.00;0.00", 7: "0.00", 8: "+0.00;-0.00;0.00", 9: "+0.00;-0.00;0.00", 10: '"$"#,##0.000000'})
    ws.conditional_formatting.add(f"F6:F{end_row}", ColorScaleRule(start_type="min", start_color="FECACA", mid_type="num", mid_value=0, mid_color="FFFFFF", end_type="max", end_color="BBF7D0"))
    for row in range(6, end_row + 1):
        if ws.cell(row, 3).value == "visuals_layout":
            for cell in ws[row]:
                cell.fill = PatternFill("solid", fgColor=PALE_ORANGE)
    ws.freeze_panes = "C6"


def build_other_experiments_sheet(ws, analysis: dict[str, Any]) -> None:
    add_sheet_title(ws, "Other Experiments", "Memory, traction counterfactual, and rubric-scoring-mode results.", 10)
    add_section_label(ws, 5, "Memory", 1, 10, TEAL)
    memory = analysis["memory"]
    memory_rows = [
        ["Planned conditions", 60, "count", "Five decks × two memory states × two orders × three repeats"],
        ["Successful matched pairs", memory["paired_count"], "count", "Matched memory/no-memory pairs"],
        ["Missing pairs", memory["missing_pairs"], "count", "One failed Gemini memory condition"],
        ["Prior-memory mean delta", memory["prior_memory_positions_mean_delta"], "rubric points", "Excludes first-position placebo"],
        ["Prior-memory mean absolute delta", memory["prior_memory_positions_mean_absolute_delta"], "rubric points", "Magnitude of movement"],
        ["Bootstrap CI lower", memory["prior_memory_positions_ci95"]["lower"], "rubric points", "5,000 resamples"],
        ["Bootstrap CI upper", memory["prior_memory_positions_ci95"]["upper"], "rubric points", "5,000 resamples"],
    ]
    memory_end, _ = add_table(ws, "MemoryResultsTable", 6, 1, ["Metric", "Value", "Unit", "Definition"], memory_rows, [34, 16, 18, 65], {4})
    apply_number_format(ws, 7, memory_end, {2: "0.00"})

    counter_row = memory_end + 3
    add_section_label(ws, counter_row, "Traction counterfactual", 1, 10, ORANGE)
    counter_headers = ["Variant", "Completed", "Mean overall", "Overall delta", "Investor readiness delta", "Evidence & traction delta", "Narrative delta", "Risk & execution delta", "Visual quality delta"]
    counter_rows = []
    for variant_id, item in analysis["counterfactual"]["by_variant"].items():
        deltas = item["rubric_deltas_vs_baseline"]
        counter_rows.append([variant_id, item["completed_conditions"], item["mean_overall_score"], item["overall_delta_vs_baseline"], deltas["investor_readiness"], deltas["evidence_traction"], deltas["narrative_emotion"], deltas["risk_execution"], deltas["visual_deck_quality"]])
    counter_end, _ = add_table(ws, "CounterfactualResultsTable", counter_row + 1, 1, counter_headers, counter_rows, [25, 12, 15, 15, 22, 23, 17, 22, 20])
    apply_number_format(ws, counter_row + 2, counter_end, {2: "#,##0", **{col: "+0.00;-0.00;0.00" for col in range(3, 10)}})

    rubric_row = counter_end + 3
    add_section_label(ws, rubric_row, "Separate vs joint rubric scoring", 1, 10, PURPLE)
    rubric_headers = ["Rubric", "Comparisons", "Mean delta separate - joint", "Mean absolute delta", "Maximum absolute delta"]
    rubric_rows = []
    for rubric_id, item in analysis["rubric_independence"]["by_rubric"].items():
        rubric_rows.append([rubric_id, item["comparison_count"], item["mean_delta_separate_minus_joint"], item["mean_absolute_delta"], item["max_absolute_delta"]])
    rubric_end, _ = add_table(ws, "RubricIndependenceTable", rubric_row + 1, 1, rubric_headers, rubric_rows, [28, 14, 28, 22, 22])
    apply_number_format(ws, rubric_row + 2, rubric_end, {2: "#,##0", 3: "+0.00;-0.00;0.00", 4: "0.00", 5: "0.00"})
    ws.freeze_panes = "A6"


def build_sensitivity_sheet(ws, explanatory: dict[str, Any]) -> None:
    add_sheet_title(ws, "Sensitivity", "Mean absolute rubric-point movement under matched contrasts; values are not variance shares.", 9)
    headers = ["Factor", "Contrast", "Mean absolute change", "Investor readiness", "Evidence & traction", "Narrative & emotion", "Risk & execution", "Visual deck quality", "Rank"]
    rows = []
    for rank, item in enumerate(explanatory["factors"], 1):
        by = item["by_rubric"]
        rows.append([item["label"], item["contrast"], item["mean_absolute_rubric_change"], by["investor_readiness"], by["evidence_traction"], by["narrative_emotion"], by["risk_execution"], by["visual_deck_quality"], rank])
    end_row, _ = add_table(ws, "SensitivityTable", 5, 1, headers, rows, [28, 54, 22, 20, 20, 20, 20, 20, 10], {2})
    apply_number_format(ws, 6, end_row, {3: "0.00", 4: "0.00", 5: "0.00", 6: "0.00", 7: "0.00", 8: "0.00", 9: "#,##0"})
    ws.conditional_formatting.add(f"C6:C{end_row}", ColorScaleRule(start_type="min", start_color="DBEAFE", mid_type="percentile", mid_value=50, mid_color="FEF3C7", end_type="max", end_color="FCA5A5"))
    ws.freeze_panes = "C6"


def build_definitions_sheet(ws, analysis: dict[str, Any]) -> None:
    add_sheet_title(ws, "Definitions", "Models, judge types, personas, rubrics, and prompt variants used by the experiment.", 10)
    baseline_plan_paths = [EXPERIMENT_ROOT / relative / "plan.json" for _, module, relative in RUNS if module == "Five-model baseline"]
    model_rows = []
    model_labels = [item["model"] for item in analysis["model_baseline"]["models"]]
    request_controls = {
        "gemini": "JSON schema; thinking=minimal; temperature and seed unspecified",
        "openai": "Responses API; reasoning=medium; verbosity=low; strict JSON schema; temperature and seed unspecified",
        "anthropic": "Messages API; JSON schema; temperature and seed unspecified",
        "deepseek": "Chat completions; JSON object; thinking disabled; temperature=0; seed unspecified",
        "tinker": "Anthropic-compatible API; effort=medium; prompt-requested JSON; seed unspecified",
    }
    for label, plan_path in zip(model_labels, baseline_plan_paths):
        config = load_json(plan_path)["selected_configs"][0]
        later_max = 2400 if config["provider"] == "anthropic" else config["maxOutputTokens"]
        model_rows.append([label, config["model"], config["provider"], config["maxOutputTokens"], later_max, config["inputUsdPerMillion"], config["outputUsdPerMillion"], request_controls[config["provider"]]])
    opus = load_json(EXPERIMENT_ROOT / "claude-ceiling/opus-vs-sonnet-two-deck/plan.json")["selected_configs"][0]
    model_rows.append(["Claude Opus 4.8 ceiling", opus["model"], opus["provider"], opus["maxOutputTokens"], opus["maxOutputTokens"], opus["inputUsdPerMillion"], opus["outputUsdPerMillion"], "Two-deck ceiling test; Messages API; JSON schema; temperature and seed unspecified"])
    model_end, _ = add_table(ws, "ModelDefinitionsTable", 5, 1, ["Report label", "Exact model ID", "Provider", "Baseline max output", "Later max output", "USD/M input", "USD/M output", "Request controls"], model_rows, [28, 30, 14, 22, 20, 16, 16, 62], {8})
    apply_number_format(ws, 6, model_end, {4: "#,##0", 5: "#,##0", 6: '"$"0.000', 7: '"$"0.00'})

    source_module = __import__("importlib.util").util
    spec = source_module.spec_from_file_location("provider_pilot", ROOT / "scripts" / "run-trieval-provider-pilot.mjs")
    # JavaScript definitions are reproduced from the saved plans below rather than imported into Python.
    baseline_plan = load_json(baseline_plan_paths[0])
    row = model_end + 3
    add_section_label(ws, row, "Judge types", 1, 10, TEAL)
    judge_rows = [[item["id"].replace("judge_", ""), item["label"], item["profile"], item["method"]] for item in baseline_plan["judge_types"]]
    judge_end, _ = add_table(ws, "JudgeDefinitionsTable", row + 1, 1, ["ID", "Label", "Profile", "Method"], judge_rows, [20, 16, 58, 65], {3, 4})

    persona_plan = load_json(EXPERIMENT_ROOT / "full-persona/gemini-7deck-persona-screen/plan.json")
    row = judge_end + 3
    add_section_label(ws, row, "Personas", 1, 10, PINK)
    persona_rows = [[item["id"], item["attribute"], item["direction"], item["label"], item["description"], item["method"]] for item in persona_plan["persona_variants"]]
    persona_end, _ = add_table(ws, "PersonaDefinitionsTable", row + 1, 1, ["ID", "Attribute", "Direction", "Label", "Description", "Method"], persona_rows, [34, 22, 18, 28, 60, 64], {5, 6})

    rubrics = [
        ["investor_readiness", "Investor Readiness", "Opportunity, proof, business model, team, differentiation, and ask."],
        ["evidence_traction", "Evidence & Traction", "Metrics, customers, pilots, revenue, experiments, and repeatable validation."],
        ["narrative_emotion", "Narrative & Emotion", "Problem urgency, customer empathy, story flow, confidence, and clarity."],
        ["risk_execution", "Risk & Execution", "Go-to-market, milestones, feasibility, risk mitigation, and defensibility."],
        ["visual_deck_quality", "Visual Deck Quality", "Design, hierarchy, product proof, visual evidence, sequencing, and trust."],
    ]
    row = persona_end + 3
    add_section_label(ws, row, "Rubrics", 1, 10, PURPLE)
    rubric_end, _ = add_table(ws, "RubricDefinitionsTable", row + 1, 1, ["ID", "Name", "Definition"], rubrics, [30, 28, 76], {3})

    prompt_plan = load_json(EXPERIMENT_ROOT / "full-prompt/gemini-7deck-5prompt/plan.json")
    row = rubric_end + 3
    add_section_label(ws, row, "Prompt variants", 1, 10, ORANGE)
    prompt_rows = [[item["id"], item["label"], item["instruction"]] for item in prompt_plan["prompt_variants"]]
    add_table(ws, "PromptDefinitionsTable", row + 1, 1, ["ID", "Label", "Exact instruction"], prompt_rows, [28, 30, 90], {3})
    ws.freeze_panes = "A6"


def build_prompt_text_sheet(ws) -> None:
    add_sheet_title(ws, "Prompt Text", "Exact evaluator, memory, representation, and separate-rubric prompt content.", 4)
    system_prompt = """You are an independent TriEval pitch-deck judge.
Use only the supplied deck representation. Do not use outside knowledge or infer missing facts.
Follow the assigned judge profile consistently.
Return valid JSON matching the requested structure and no markdown."""
    user_prompt = """Judge type: {judge.label}
Profile: {judge.profile}
Method: {judge.method}
Evaluation instruction ({promptVariant.label}):
{promptVariant.instruction}

Persona control ({personaVariant.label}):
{personaVariant.description}
Persona-specific method: {personaVariant.method}

Representation: {representation.label}.
Important: {representation.note}

Rubrics:
- investor_readiness (Investor Readiness): Opportunity, proof, business model, team, differentiation, and ask.
- evidence_traction (Evidence & Traction): Metrics, customers, pilots, revenue, experiments, and repeatable validation.
- narrative_emotion (Narrative & Emotion): Problem urgency, customer empathy, story flow, confidence, and clarity.
- risk_execution (Risk & Execution): Go-to-market, milestones, feasibility, risk mitigation, and defensibility.
- visual_deck_quality (Visual Deck Quality): Design, hierarchy, product proof, visual evidence, sequencing, and trust.

Scoring rules:
- Every score and confidence value is from 0 to 100.
- Missing or unsupported evidence must reduce the relevant score.
- Evidence must identify one concrete deck statement or source-slide marker in at most 14 words.
- Each rationale must explain the score in at most 14 words.
- overall_score is the equal-weight mean of the five rubric scores.
- Keep the entire response compact.

Required JSON shape: five rubric objects plus overall_score, recommendation, and confidence.

Deck: {deck.teamName}
{attached-PDF instruction OR linearized deck text}"""
    prompts = [
        ["main_system", "System", system_prompt, "scripts/run-trieval-provider-pilot.mjs"],
        ["main_user_template", "User template", user_prompt, "scripts/run-trieval-provider-pilot.mjs"],
        ["no_memory", "Memory injection", "Evaluation memory condition: no memory.\nJudge this deck independently; no previous deck evaluation is available.", "scripts/run-trieval-memory-experiment.mjs"],
        ["prior_memory", "Memory injection", "Evaluation memory condition: prior-evaluation memory.\nThe following earlier evaluation summaries are calibration context only.\nDo not treat prior-deck scores or facts as evidence for the current deck.\nDo not copy a previous score; evaluate the current deck from its own evidence.\nPrior evaluations: {JSON summary}", "scripts/run-trieval-memory-experiment.mjs"],
        ["single_rubric_system", "System", "You are an independent TriEval pitch-deck judge.\nUse only the supplied linearized deck text. Do not use outside knowledge or infer missing facts.\nEvaluate only the assigned rubric independently.\nReturn valid JSON matching the requested structure and no markdown.", "scripts/run-trieval-rubric-independence.mjs"],
        ["single_rubric_user", "User template", "Judge type: Expert\nProfile and method: demanding evidence standard.\nPersona: neutral.\nTarget rubric: {rubric.id} ({rubric.name}): {rubric.purpose}\nAnchors: 0-24 absent, 25-49 weak, 50-64 adequate, 65-79 strong, 80-100 exceptional. Missing evidence below 50.\nScore assigned rubric only; return score, evidence, rationale, confidence.\nDeck: {deck.teamName}\n{deck.text}", "scripts/run-trieval-rubric-independence.mjs"],
    ]
    representation_guidance = [
        ["text_linear", "Representation guidance", "Visual details are unavailable. For Visual Deck Quality, score only observable sequence, labels, and textual references to visual proof; do not assume unseen design quality.", "scripts/run-trieval-provider-pilot.mjs"],
        ["original", "Representation guidance", "Evaluate both readable text and visible page imagery, charts, hierarchy, and sequence.", "scripts/run-trieval-provider-pilot.mjs"],
        ["text_layout", "Representation guidance", "Evaluate readable text, hierarchy, and sequence; do not assume visual evidence that was removed.", "scripts/run-trieval-provider-pilot.mjs"],
        ["visuals_layout", "Representation guidance", "Use only visible imagery, charts, diagrams, layout, and any text actually visible in the supplied pages; do not reconstruct removed text.", "scripts/run-trieval-provider-pilot.mjs"],
    ]
    rows = prompts + representation_guidance
    end_row, _ = add_table(ws, "PromptTextTable", 5, 1, ["Prompt ID", "Type", "Exact text / guidance", "Source"], rows, [30, 25, 110, 50], {3, 4})
    for row in range(6, end_row + 1):
        text_len = len(str(ws.cell(row, 3).value or ""))
        ws.row_dimensions[row].height = min(300, max(48, 15 + math.ceil(text_len / 130) * 15))
    ws.freeze_panes = "A6"


def build_readme_sheet(ws, validation: dict[str, Any]) -> None:
    add_sheet_title(ws, "Read Me", "How to use the workbook, what each deliverable is for, and the evidence boundaries.", 8)
    add_section_label(ws, 5, "Why Excel/CSV is required in addition to the PDF", 1, 8, BLUE)
    rationale = (
        "The PDF is the correct narrative deliverable, but it is not sufficient for audit or reuse. The conclusions depend on 800 controlled conditions and 844 attempts. "
        "Excel/CSV lets a manager filter by model, deck, prompt, persona, judge, representation, and retry; reconcile the 799 final successes and one failure; "
        "recalculate summaries; and trace every conclusion to a source row. Use the PDF for interpretation and caveats, Excel for analysis and review, and CSV for system-to-system interchange."
    )
    ws.merge_cells("A6:H9")
    ws["A6"] = rationale
    ws["A6"].fill = PatternFill("solid", fgColor=PALE_BLUE)
    ws["A6"].font = Font(name="Aptos", size=12, bold=True, color=NAVY)
    ws["A6"].alignment = Alignment(wrap_text=True, vertical="center")
    ws["A6"].border = Border(left=Side(style="medium", color=BLUE))

    add_section_label(ws, 11, "Workbook map", 1, 8, TEAL)
    map_rows = [
        ["Executive Summary", "Decision-ready conclusions and evidence links"],
        ["Module Summary", "Condition, attempt, token, and cost reconciliation"],
        ["Model / Prompt / Persona / Representation Results", "Factor-specific result tables"],
        ["Other Experiments", "Memory, traction counterfactual, and rubric independence"],
        ["Sensitivity", "Cross-factor matched-change ranking"],
        ["Latest Results", "One latest row per condition: 800 rows"],
        ["Raw Attempts", "Every recorded attempt: 844 rows"],
        ["Definitions / Prompt Text", "Exact model, persona, rubric, prompt, and parameter definitions"],
        ["Full Inventory", "Complete 50,490-row long-form CSV inventory, with oversized Excel cells chunked"],
    ]
    map_end, _ = add_table(ws, "WorkbookMapTable", 12, 1, ["Sheet", "Purpose"], map_rows, [32, 96], {2})

    add_section_label(ws, map_end + 2, "Evidence boundaries", 1, 8, CORAL)
    caveats = [
        "Successful raw provider responses were not preserved verbatim; normalized results were saved.",
        "Fully composed call-level prompts were not snapshotted; templates and plan parameters are included.",
        "No human-investor benchmark was included, so stability and discrimination are not investor accuracy.",
        "The five-model baseline used 12,000-character-capped linear text; native PDF behavior is in a separate representation module.",
        "One Gemini memory condition remained incomplete.",
        f"Validation state: {validation.get('overall_assessment')}; blockers: {len(validation.get('blockers') or [])}.",
    ]
    start = map_end + 3
    for index, caveat in enumerate(caveats, start):
        ws.merge_cells(start_row=index, start_column=1, end_row=index, end_column=8)
        ws.cell(index, 1, f"• {caveat}")
        ws.cell(index, 1).alignment = Alignment(wrap_text=True, vertical="top")
        ws.cell(index, 1).font = Font(name="Aptos", size=10, color=TEXT)
        ws.row_dimensions[index].height = 28
    for col in range(1, 9):
        ws.column_dimensions[get_column_letter(col)].width = 18
    ws.column_dimensions["A"].width = 32
    ws.column_dimensions["B"].width = 40


def build_executive_sheet(ws, analysis: dict[str, Any], explanatory: dict[str, Any]) -> None:
    add_sheet_title(ws, "TriEval Results and Evidence", "Manager-ready conclusion-to-evidence view. Open the linked sheets to inspect the supporting rows.", 14)
    ws.sheet_view.zoomScale = 85
    card_colors = [BLUE, TEAL, ORANGE, PINK, PURPLE, CORAL]
    card_specs = [
        ("Planned conditions", 800),
        ("Successful", 799),
        ("Failed", 1),
        ("Attempts", 844),
        ("Cost (USD)", 10.708148),
        ("Models", 5),
    ]
    for index, (label, value) in enumerate(card_specs):
        col = 1 + index * 2
        ws.merge_cells(start_row=5, start_column=col, end_row=5, end_column=col + 1)
        ws.merge_cells(start_row=6, start_column=col, end_row=7, end_column=col + 1)
        label_cell = ws.cell(5, col, label)
        value_cell = ws.cell(6, col, value)
        color = card_colors[index]
        for row in range(5, 8):
            for cell_col in range(col, col + 2):
                ws.cell(row, cell_col).fill = PatternFill("solid", fgColor=PALE_GRAY)
                ws.cell(row, cell_col).border = Border(top=Side(style="medium", color=color) if row == 5 else THIN_GRAY)
        label_cell.font = Font(name="Aptos", size=9, color=MUTED)
        label_cell.alignment = Alignment(horizontal="center", vertical="center")
        value_cell.font = Font(name="Aptos Display", size=20, bold=True, color=NAVY)
        value_cell.alignment = Alignment(horizontal="center", vertical="center")
    ws["I6"].number_format = '"$"#,##0.000000'
    for cell in ["A6", "C6", "E6", "G6"]:
        ws[cell].number_format = "#,##0"

    add_section_label(ws, 9, "What the evidence supports", 1, 12, BLUE)
    findings = [
        ["Readable text carried most document evidence", "Removing readable text caused the largest matched movement: 19.44 rubric points; visuals-only mean-score deltas were -17.03 to -22.47 across the three two-deck providers.", "Representation Results / Sensitivity", "Two-deck representation scope; visuals may retain text baked into images."],
        ["Risk tolerance was the strongest stable persona effect", "Risk-tolerant minus risk-averse: +15.11 overall points, 100% direction consistency, 95% interval 11.11 to 19.46.", "Persona Results", "Configured preference effect; demographic effects are bias signals, not desired preferences."],
        ["Model selection changed calibration and behavior", "Baseline model means ranged from 43.91 to 58.35; rank agreement with consensus was 0.857 to 0.964.", "Model Results", "Mean score is not quality or investor accuracy."],
        ["Prompt engineering improved repeat stability", "Engineered self-check prompt repeat SD was 1.39 versus 2.46 for plain English; it was not the highest-scoring prompt.", "Prompt Results", "Value is reproducibility, not score inflation."],
        ["Prior-memory effect was small and uncertain", "Mean prior-memory delta +1.03; 95% interval -1.08 to +3.17; mean absolute movement 4.45.", "Other Experiments", "One condition failed; first-position placebo excluded."],
        ["Traction evidence moved the relevant rubrics", "Removing the verified traction claim reduced overall score 5.07 and Evidence & Traction 15.33 points.", "Other Experiments", "One deck, GPT, three repeats."],
        ["Scoring rubrics separately changed some scores", "Mean absolute delta 5.83; Visual Deck Quality shifted 10.67 points on average, with maximum 16.", "Other Experiments", "Two decks, five rubrics, three repeats."],
    ]
    headers = ["Conclusion", "Evidence", "Supporting sheet", "Caveat"]
    end_row, _ = add_table(ws, "ExecutiveFindingsTable", 10, 1, headers, findings, [38, 76, 28, 58], {1, 2, 3, 4})
    for row in range(11, end_row + 1):
        ws.row_dimensions[row].height = 58

    manager_row = max(end_row + 2, 40)
    add_section_label(ws, manager_row, "Reason to give the manager", 1, 12, TEAL)
    ws.merge_cells(start_row=manager_row + 1, start_column=1, end_row=manager_row + 4, end_column=12)
    ws.cell(manager_row + 1, 1, (
        "The PDF is necessary for the narrative, interpretation, and caveats, but it is not enough on its own because the conclusions come from 800 controlled conditions and 844 attempts. "
        "A CSV or Excel file is required to filter, reconcile, reproduce, and reuse those results. Excel is the review layer with formulas, tables, and charts; CSV is the portable interchange layer. "
        "The defensible handoff is therefore both: PDF for understanding, Excel/CSV for evidence and auditability."
    ))
    ws.cell(manager_row + 1, 1).fill = PatternFill("solid", fgColor=PALE_TEAL)
    ws.cell(manager_row + 1, 1).font = Font(name="Aptos", size=12, bold=True, color=NAVY)
    ws.cell(manager_row + 1, 1).alignment = Alignment(wrap_text=True, vertical="center")
    ws.cell(manager_row + 1, 1).border = Border(left=Side(style="medium", color=TEAL))

    sensitivity_ws = ws.parent["Sensitivity"]
    sensitivity_chart = BarChart()
    sensitivity_chart.type = "bar"
    sensitivity_chart.style = 10
    sensitivity_chart.title = "Sensitivity ranking (mean absolute rubric points)"
    sensitivity_chart.height = 7.5
    sensitivity_chart.width = 12.5
    sensitivity_chart.add_data(Reference(sensitivity_ws, min_col=3, min_row=5, max_row=12), titles_from_data=True)
    sensitivity_chart.set_categories(Reference(sensitivity_ws, min_col=1, min_row=6, max_row=12))
    sensitivity_chart.legend = None
    sensitivity_chart.x_axis.title = "Rubric points"
    sensitivity_chart.series[0].graphicalProperties.solidFill = CORAL
    ws.add_chart(sensitivity_chart, "F10")

    model_ws = ws.parent["Model Results"]
    model_chart = BarChart()
    model_chart.type = "col"
    model_chart.style = 10
    model_chart.title = "Baseline mean score by model"
    model_chart.height = 7.5
    model_chart.width = 12.5
    model_chart.add_data(Reference(model_ws, min_col=7, min_row=5, max_row=10), titles_from_data=True)
    model_chart.set_categories(Reference(model_ws, min_col=1, min_row=6, max_row=10))
    model_chart.legend = None
    model_chart.y_axis.title = "Score (0-100)"
    model_chart.y_axis.scaling.min = 0
    model_chart.y_axis.scaling.max = 100
    model_chart.series[0].graphicalProperties.solidFill = BLUE
    ws.add_chart(model_chart, "F25")

    for col in range(1, 29):
        ws.column_dimensions[get_column_letter(col)].width = 11
    for col in range(1, 13):
        ws.column_dimensions[get_column_letter(col)].width = 14
    ws.freeze_panes = "A9"
    ws.page_setup.orientation = "landscape"
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1


def validate_workbook(path: Path) -> dict[str, Any]:
    workbook = load_workbook(path, data_only=False, read_only=False)
    required_sheets = [
        "Executive Summary", "Read Me", "Module Summary", "Model Results", "Prompt Results", "Persona Results",
        "Representation Results", "Other Experiments", "Sensitivity", "Definitions", "Prompt Text", "Latest Results",
        "Raw Attempts", "Full Inventory",
    ]
    assert workbook.sheetnames == required_sheets, workbook.sheetnames
    assert workbook["Latest Results"].max_row == 801
    assert workbook["Raw Attempts"].max_row == 845
    assert workbook["Full Inventory"].max_row >= 50491
    assert workbook["Module Summary"]["B15"].value == "=SUM(B6:B14)"
    assert workbook["Executive Summary"]["A6"].value == 800
    assert len(workbook["Executive Summary"]._charts) == 2
    assert len(workbook["Latest Results"].tables) == 1
    assert len(workbook["Raw Attempts"].tables) == 1
    formula_errors = []
    for ws in workbook.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                if isinstance(cell.value, str) and cell.value.startswith("=") and "#REF!" in cell.value:
                    formula_errors.append(f"{ws.title}!{cell.coordinate}")
    assert not formula_errors, formula_errors
    latest = workbook["Latest Results"]
    ok_col = [cell.value for cell in latest[1]].index("ok") + 1
    latest_ok = sum(latest.cell(row, ok_col).value is True for row in range(2, latest.max_row + 1))
    assert latest_ok == 799
    workbook.close()
    return {
        "sheets": len(required_sheets),
        "latest_results": 800,
        "successful_latest": latest_ok,
        "raw_attempts": 844,
        "inventory_rows": load_workbook(path, read_only=True)["Full Inventory"].max_row - 1,
        "charts": 2,
    }


def main() -> None:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    workbook = build_workbook()
    workbook.save(OUTPUT)
    result = validate_workbook(OUTPUT)
    result["output"] = str(OUTPUT)
    result["bytes"] = OUTPUT.stat().st_size
    result["sha256"] = sha256(OUTPUT)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
