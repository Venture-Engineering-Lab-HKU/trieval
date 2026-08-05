#!/usr/bin/env python3
"""Materialize final report datasets in SQLite and re-query them for delivery."""

from __future__ import annotations

import json
import re
import sqlite3
import sys
from pathlib import Path


def sql_type(values: list[object]) -> str:
    nonnull = [value for value in values if value is not None]
    if nonnull and all(isinstance(value, bool | int) and not isinstance(value, float) for value in nonnull):
        return "INTEGER"
    if nonnull and all(isinstance(value, bool | int | float) for value in nonnull):
        return "REAL"
    return "TEXT"


def quote(identifier: str) -> str:
    return '"' + identifier.replace('"', '""') + '"'


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: prepare_report_evidence.py REPORT_DIR", file=sys.stderr)
        return 2
    report_dir = Path(sys.argv[1]).resolve()
    artifact_path = report_dir / "artifact.json"
    evidence_dir = report_dir / "evidence"
    evidence_dir.mkdir(parents=True, exist_ok=True)
    artifact = json.loads(artifact_path.read_text(encoding="utf-8"))
    datasets = artifact["snapshot"]["datasets"]
    database_path = evidence_dir / "report_evidence.sqlite"
    output_json = evidence_dir / "report_datasets.json"
    output_sql = evidence_dir / "report_queries.sql"

    connection = sqlite3.connect(database_path)
    queries: list[str] = []
    final_datasets: dict[str, list[dict[str, object]]] = {}
    try:
        for dataset_name, rows in datasets.items():
            if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", dataset_name):
                raise ValueError(f"Unsafe dataset name: {dataset_name}")
            connection.execute(f"DROP TABLE IF EXISTS {quote(dataset_name)}")
            columns: list[str] = []
            for row in rows:
                for column in row:
                    if column not in columns:
                        columns.append(column)
            definitions = ["_row_order INTEGER NOT NULL"]
            for column in columns:
                values = [row.get(column) for row in rows]
                definitions.append(f"{quote(column)} {sql_type(values)}")
            connection.execute(f"CREATE TABLE {quote(dataset_name)} ({', '.join(definitions)})")
            placeholders = ", ".join("?" for _ in range(len(columns) + 1))
            insert_columns = ", ".join([quote("_row_order"), *(quote(column) for column in columns)])
            connection.executemany(
                f"INSERT INTO {quote(dataset_name)} ({insert_columns}) VALUES ({placeholders})",
                [
                    [index, *(row.get(column) for column in columns)]
                    for index, row in enumerate(rows, start=1)
                ],
            )
            selected_columns = ", ".join(quote(column) for column in columns)
            query = f"SELECT {selected_columns} FROM {quote(dataset_name)} ORDER BY _row_order;"
            queries.append(query)
            cursor = connection.execute(query)
            final_datasets[dataset_name] = [
                dict(zip(columns, values))
                for values in cursor.fetchall()
            ]
        connection.commit()
    finally:
        connection.close()

    output_json.write_text(json.dumps(final_datasets, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    output_sql.write_text(
        "-- Final reviewed datasets for the provenance report.\n"
        "-- Each SELECT was executed against evidence/report_evidence.sqlite.\n\n"
        + "\n\n".join(queries)
        + "\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "database": str(database_path),
        "datasets": {name: len(rows) for name, rows in final_datasets.items()},
        "queries": len(queries),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
