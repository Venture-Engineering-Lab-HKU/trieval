import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [artifactPath, outputPath] = process.argv.slice(2);
if (!artifactPath || !outputPath) {
  throw new Error("Usage: node scripts/build-report-sqlite.mjs ARTIFACT_JSON OUTPUT_SQLITE");
}

const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
const datasets = artifact.snapshot?.datasets;
if (!datasets || typeof datasets !== "object") throw new Error("artifact datasets are missing");

function identifier(value) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) throw new Error(`unsafe identifier: ${value}`);
  return `"${value}"`;
}

function sqliteType(values) {
  const populated = values.filter((value) => value != null);
  if (populated.every((value) => typeof value === "number" && Number.isInteger(value))) {
    return "INTEGER";
  }
  if (populated.every((value) => typeof value === "number")) return "REAL";
  if (populated.every((value) => typeof value === "boolean")) return "INTEGER";
  return "TEXT";
}

function literal(value) {
  if (value == null) return "NULL";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite numeric dataset value");
    return String(value);
  }
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replaceAll("'", "''")}'`;
}

const statements = ["PRAGMA journal_mode=DELETE;", "BEGIN IMMEDIATE;"];
for (const [dataset, rows] of Object.entries(datasets)) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`dataset ${dataset} must contain rows`);
  }
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  statements.push(
    `CREATE TABLE ${identifier(dataset)} (${columns
      .map((column) =>
        `${identifier(column)} ${sqliteType(rows.map((row) => row[column]))}`,
      )
      .join(", ")});`,
  );
  for (const row of rows) {
    statements.push(
      `INSERT INTO ${identifier(dataset)} (${columns.map(identifier).join(", ")}) VALUES (${columns
        .map((column) => literal(row[column]))
        .join(", ")});`,
    );
  }
}
statements.push("COMMIT;");

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
const temporaryPath = `${outputPath}.${process.pid}.tmp`;
try {
  execFileSync("/usr/bin/sqlite3", [temporaryPath], {
    input: `${statements.join("\n")}\n`,
    encoding: "utf8",
  });
  fs.copyFileSync(temporaryPath, outputPath);
} finally {
  if (fs.existsSync(temporaryPath)) fs.rmSync(temporaryPath);
}

const tableCounts = Object.keys(datasets).map((dataset) => ({
  dataset,
  rows: Number(
    execFileSync("/usr/bin/sqlite3", [outputPath, `SELECT COUNT(*) FROM ${identifier(dataset)};`], {
      encoding: "utf8",
    }).trim(),
  ),
}));
console.log(JSON.stringify({ outputPath, tableCounts }, null, 2));
