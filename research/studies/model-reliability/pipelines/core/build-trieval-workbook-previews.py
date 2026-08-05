#!/usr/bin/env python3
from copy import copy
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.utils import get_column_letter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "outputs" / "trieval-results" / "trieval-results-and-evidence.xlsx"
OUTPUT_DIR = ROOT / "tmp" / "excel-review-sheets"


def main() -> None:
    source = load_workbook(SOURCE, data_only=False)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for old_file in OUTPUT_DIR.glob("*.xlsx"):
        old_file.unlink()

    for index, source_sheet in enumerate(source.worksheets, start=1):
        preview = Workbook()
        target = preview.active
        target.title = source_sheet.title
        target.sheet_view.showGridLines = source_sheet.sheet_view.showGridLines
        target.freeze_panes = source_sheet.freeze_panes
        max_row = min(source_sheet.max_row, 45)
        max_col = min(source_sheet.max_column, 18)

        for row in source_sheet.iter_rows(min_row=1, max_row=max_row, min_col=1, max_col=max_col):
            for source_cell in row:
                target_cell = target[source_cell.coordinate]
                target_cell.value = source_cell.value
                if source_cell.has_style:
                    target_cell.font = copy(source_cell.font)
                    target_cell.fill = copy(source_cell.fill)
                    target_cell.border = copy(source_cell.border)
                    target_cell.alignment = copy(source_cell.alignment)
                    target_cell.number_format = source_cell.number_format
                    target_cell.protection = copy(source_cell.protection)

        for merged_range in source_sheet.merged_cells.ranges:
            if merged_range.max_row <= max_row and merged_range.max_col <= max_col:
                target.merge_cells(str(merged_range))

        for col_index in range(1, max_col + 1):
            letter = get_column_letter(col_index)
            target.column_dimensions[letter].width = source_sheet.column_dimensions[letter].width
        for row_index in range(1, max_row + 1):
            target.row_dimensions[row_index].height = source_sheet.row_dimensions[row_index].height

        target.sheet_view.zoomScale = min(source_sheet.sheet_view.zoomScale or 100, 90)
        target.sheet_properties.pageSetUpPr.fitToPage = True
        target.page_setup.orientation = "landscape"
        target.page_setup.fitToWidth = 1
        preview.active = 0
        preview.save(OUTPUT_DIR / f"{index:02d}-{source_sheet.title.replace(' ', '-')}.xlsx")

    source.close()
    print(f"Created {len(source.sheetnames)} preview workbooks in {OUTPUT_DIR}")


if __name__ == "__main__":
    main()
