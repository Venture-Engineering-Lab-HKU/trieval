import fs from "node:fs/promises";
import path from "node:path";

const reportDir = path.resolve("pitch_deck_pdf_evaluation_workspace/reports/cohort4_a8_scores_provenance_2026-08-04");
const evidenceDir = path.join(reportDir, "evidence");
const analysis = JSON.parse(await fs.readFile(path.join(evidenceDir, "analysis_summary.json"), "utf8"));
const audit = JSON.parse(await fs.readFile(path.join(evidenceDir, "workbook_ooxml_audit.json"), "utf8"));
let materializedDatasets = null;
let reportSql = null;
try {
  materializedDatasets = JSON.parse(await fs.readFile(path.join(evidenceDir, "report_datasets.json"), "utf8"));
  reportSql = await fs.readFile(path.join(evidenceDir, "report_queries.sql"), "utf8");
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const title = "Cohort 4 A8 Scores — Provenance & Parameter Audit";
const generatedAt = "2026-08-04T16:01:55Z";

const evaluatorOrder = ["Fanny", "Scott", "Hoss"];
const ratings = [1, 2, 3, 4, 5];
const scoreDistribution = evaluatorOrder.flatMap((evaluator) => {
  const summary = analysis.evaluators[evaluator].score_summary;
  return ratings.map((rating) => ({
    evaluator,
    rating: String(rating),
    score_count: summary.distribution[`${rating}.0`] ?? 0,
    total_score_cells: summary.count,
    share: (summary.distribution[`${rating}.0`] ?? 0) / summary.count,
  }));
});

const evaluatorSummary = evaluatorOrder.map((evaluator) => {
  const item = analysis.evaluators[evaluator];
  return {
    evaluator,
    teams: item.team_row_count,
    criteria_per_team: item.criterion_count,
    score_cells: item.score_cell_count,
    mean_score: item.score_summary.mean,
    median_score: item.score_summary.median,
    population_sd: item.score_summary.population_sd,
    minimum_score: item.score_summary.min,
    maximum_score: item.score_summary.max,
    average_feedback_words: item.comment_signals.average_words,
  };
});

const linguisticSignals = evaluatorOrder.map((evaluator) => {
  const signals = analysis.evaluators[evaluator].comment_signals;
  return {
    evaluator,
    comments: signals.comment_count,
    average_words: signals.average_words,
    generic_opening_count: signals.generic_opening_count,
    generic_opening_rate: signals.generic_opening_rate,
    assignment_mention_count: signals.mentions_assignment_count,
    assignment_mention_rate: signals.mentions_assignment_rate,
    overall_mention_count: signals.mentions_overall_count,
    overall_mention_rate: signals.mentions_overall_rate,
  };
});

const pairwiseComparisons = analysis.cross_evaluator_common_score_comparisons.map((row) => ({
  evaluator_pair: `${row.left}–${row.right}`,
  teams: row.team_count,
  correlation_of_team_mean_scores: row.pearson_team_mean_scores,
  mean_absolute_difference: row.mean_absolute_difference_team_mean_scores,
}));

const sheetByName = Object.fromEntries(audit.sheets.map((sheet) => [sheet.name, sheet]));
const cellMap = (sheetName) => new Map(sheetByName[sheetName].cells.map((cell) => [cell.ref, cell.value]));
const fannyCells = cellMap("Fanny");
const scottCells = cellMap("Scott");

const scoringSchema = [
  {
    criterion: "Novelty",
    canonical_key: "novelty",
    fanny_hoss_cell: "D2",
    fanny_hoss_wording: fannyCells.get("D2"),
    scott_cell: "C1",
    scott_wording: scottCells.get("C1"),
    inclusion: "All three",
  },
  {
    criterion: "Market-gap realism",
    canonical_key: "market_gap_realism",
    fanny_hoss_cell: "E2",
    fanny_hoss_wording: fannyCells.get("E2"),
    scott_cell: "D1",
    scott_wording: scottCells.get("D1"),
    inclusion: "All three",
  },
  {
    criterion: "Early-adopter clarity",
    canonical_key: "early_adopter_clarity",
    fanny_hoss_cell: "F2",
    fanny_hoss_wording: fannyCells.get("F2"),
    scott_cell: "E1",
    scott_wording: scottCells.get("E1"),
    inclusion: "All three",
  },
  {
    criterion: "Market attractiveness",
    canonical_key: "market_attractiveness",
    fanny_hoss_cell: "G2",
    fanny_hoss_wording: fannyCells.get("G2"),
    scott_cell: "F1",
    scott_wording: scottCells.get("F1"),
    inclusion: "All three",
  },
  {
    criterion: "Solution quality / product–market fit",
    canonical_key: "solution_quality_fit",
    fanny_hoss_cell: "H2",
    fanny_hoss_wording: fannyCells.get("H2"),
    scott_cell: "G1",
    scott_wording: scottCells.get("G1"),
    inclusion: "All three",
  },
  {
    criterion: "Launch readiness",
    canonical_key: "launch_readiness",
    fanny_hoss_cell: "I2",
    fanny_hoss_wording: fannyCells.get("I2"),
    scott_cell: "H1",
    scott_wording: scottCells.get("H1"),
    inclusion: "All three",
  },
  {
    criterion: "Size / growth / competitiveness",
    canonical_key: "size_growth_competitiveness",
    fanny_hoss_cell: "—",
    fanny_hoss_wording: "Not a separate score field",
    scott_cell: "I1",
    scott_wording: scottCells.get("I1"),
    inclusion: "Scott only",
  },
  {
    criterion: "Team potential",
    canonical_key: "team_potential",
    fanny_hoss_cell: "J2",
    fanny_hoss_wording: fannyCells.get("J2"),
    scott_cell: "J1",
    scott_wording: scottCells.get("J1"),
    inclusion: "All three",
  },
  {
    criterion: "Investment interest",
    canonical_key: "investment_interest",
    fanny_hoss_cell: "K2",
    fanny_hoss_wording: fannyCells.get("K2"),
    scott_cell: "K1",
    scott_wording: scottCells.get("K1"),
    inclusion: "All three",
  },
];

const rubricCells = cellMap("Rubrics");
let rubricSection = "";
const rubricLines = [];
for (let row = 2; row <= 30; row += 1) {
  const sectionCell = rubricCells.get(`A${row}`);
  const instruction = rubricCells.get(`B${row}`);
  if (sectionCell !== null && sectionCell !== undefined && String(sectionCell).trim() !== "") {
    rubricSection = String(sectionCell);
  }
  if (instruction !== null && instruction !== undefined && String(instruction).trim() !== "") {
    rubricLines.push({
      order: rubricLines.length + 1,
      section: rubricSection,
      source_cell: `B${row}`,
      instruction: String(instruction),
    });
  }
}

const zipTimestamps = [...new Set(audit.package.entries.map((entry) => entry.zip_timestamp_local_unspecified))];
const provenanceParameters = [
  ["Artifact type", "Verified", "Static XLSX evaluator workbook; no aggregate report sheet", "Four visible sheets: three evaluator tabs and one rubric tab", "High"],
  ["Source filename", "Verified", audit.input.name, "Filesystem and package inspection", "High"],
  ["SHA-256", "Verified", audit.input.sha256, "Full-file cryptographic digest", "High"],
  ["File size", "Verified", `${audit.input.size_bytes.toLocaleString("en-US")} bytes`, "Filesystem stat", "High"],
  ["Filesystem creation time", "Verified", "26 Jul 2026, 11:04:12 IST", "macOS birth time; this is not the original document-creation time", "High for local copy"],
  ["Filesystem modification time", "Verified", "26 Jul 2026, 11:04:54 IST", "macOS modification time for this local copy", "High for local copy"],
  ["Internal ZIP-part timestamp", "Verified", `${zipTimestamps.join(", ")} (timezone not stored)`, "All 20 OOXML package parts carry the same ZIP timestamp", "High"],
  ["Creator / last editor", "Unknown", "Not recorded", "docProps/core.xml is absent", "High that it is absent"],
  ["Exporting application", "Unknown", "Not recorded", "docProps/app.xml is absent", "High that it is absent"],
  ["Exporter fingerprint", "Inferred", "Consistent with an online-spreadsheet export, but the application cannot be named safely", "No document properties; Arial-heavy styles; empty drawing parts; web-style hyperlink formatting", "Low"],
  ["Visible worksheets", "Verified", "Fanny; Scott; Hoss; Rubrics", "xl/workbook.xml", "High"],
  ["Hidden worksheets", "Verified", "0", "Every sheet state is visible", "High"],
  ["Team population", "Verified", "50 teams", "All three evaluator tabs contain the same 50 IDs and teams in the same order", "High"],
  ["Evaluator records", "Verified", "150 team–evaluator records", "50 rows × 3 evaluator tabs", "High"],
  ["Entered numeric scores", "Verified", "1,250", "Fanny 400; Scott 450; Hoss 400", "High"],
  ["Feedback comments", "Verified", "150 nonblank comments", "One per evaluator record", "High"],
  ["Observed score scale", "Verified", "Integers 1–5", "All 1,250 score cells are within 1–5", "High"],
  ["Written score anchors", "Unknown", "Not recorded", "No definition of what 1, 2, 3, 4, or 5 means", "High that they are absent"],
  ["Scoring schema", "Verified", "Fanny and Hoss: 8 fields; Scott: 9 fields", "Scott alone includes Size/Growth/Competitiveness as an extra numeric field", "High"],
  ["Weighting", "Unknown", "Not recorded", "No formulas, weighting cells, or aggregation instructions", "High that it is absent"],
  ["Composite / total score", "Not implemented", "No workbook total or ranking", "0 formulas and no aggregate sheet", "High"],
  ["Formulas", "Verified", "0", "All four worksheet XML parts inspected", "High"],
  ["Defined names", "Verified", "0", "xl/workbook.xml", "High"],
  ["Macros / VBA", "Verified absent", "None", "No vbaProject.bin", "High"],
  ["External data connections", "Verified absent", "None", "No connections.xml or external-link parts", "High"],
  ["Tables / pivots", "Verified absent", "None", "No table or pivot-table parts", "High"],
  ["Hyperlinks", "Verified", "6 hyperlink relationships across evaluator tabs", "Four in Fanny, one in Scott, one in Hoss", "High"],
  ["Exact LLM system prompt", "Unknown", "Not stored in the workbook or adjacent provenance files", "No prompt sheet, custom property, note, comment, or generation log", "High that this file does not contain it"],
  ["Exact LLM user prompt", "Unknown", "Not stored; only rubric and column questions are recoverable", "Rubrics!A1:B30 plus evaluator headers", "High that this file does not contain it"],
  ["Model provider / model / version", "Unknown", "Not recorded", "No model identifier anywhere in the OOXML package", "High that it is absent"],
  ["Temperature / top-p / token limit / seed", "Unknown", "Not recorded", "No request or generation metadata", "High that it is absent"],
  ["API endpoint / request ID / response ID", "Unknown", "Not recorded", "No API logs or embedded metadata", "High that it is absent"],
  ["AI versus human authorship", "Unresolved", "The workbook names evaluator tabs but does not establish how each comment was authored", "Style cannot identify a model; no chat transcript or API log is present", "High that attribution is unresolved"],
  ["Hoss feedback style", "Descriptive signal", "More formulaic than the other tabs; possible AI assistance remains an unverified hypothesis", "62% generic openings, 58% mention ‘assignment’, 68% mention ‘overall’", "Moderate for style; low for AI attribution"],
  ["Rubric content", "Verified", "Five conceptual sections with 29 instruction lines", "Rubrics!A2:B30", "High"],
  ["Workbook provenance completeness", "Verified assessment", "Insufficient for exact model-run reproduction", "Missing prompt, model, decoding settings, original author/export history, input hashes, and request logs", "High"],
].map(([parameter, status, recovered_value, evidence, confidence], index) => ({
  order: index + 1,
  parameter,
  status,
  recovered_value,
  evidence,
  confidence,
}));

const packageInventory = audit.sheets.map((sheet) => ({
  sheet: sheet.name,
  state: sheet.state,
  observed_range: sheet.observed_dimension,
  physical_cells: sheet.physical_cell_count,
  nonblank_cells: sheet.nonempty_cell_count,
  formulas: sheet.formula_count,
  merged_ranges: sheet.merged_ranges.join(", ") || "None",
  hyperlinks: sheet.hyperlinks.length,
  data_validations: sheet.data_validation_count,
  conditional_format_blocks: sheet.conditional_formatting_blocks,
}));

const headlineMetrics = [{
  teams: analysis.totals.unique_teams,
  evaluators: evaluatorOrder.length,
  score_cells: analysis.totals.score_cells,
  comments: analysis.totals.comments,
  formulas: audit.sheets.reduce((sum, sheet) => sum + sheet.formula_count, 0),
}];

const reconstructedPrompt = `Review one team's A8 pitch deck in the context of Thailand. Use the workbook's rubric and provide an integer score from 1 to 5 for each criterion below:\n\n1. Novelty of the business idea.\n2. Realism of the identified market gap.\n3. Clarity and plausibility of the early-adopter or beachhead customer.\n4. Market attractiveness, considering growth, competition, regulation, and entry barriers.\n5. Solution potential, including prototype communication, uniqueness, and product–market fit.\n6. Launch readiness, including sales strategy, go-to-market strategy, roadmap, fundraising realism, risk, data, and evidence.\n7. Team potential, including network, capital, knowledge, execution, and conflict resolution.\n8. Overall investment interest: whether you would move the team to the next fundraising or diligence phase.\n\nAlso provide a free-text Comment / Feedback response grounded in the deck.\n\nImportant: this is a reconstruction from workbook fields, not the historical prompt. The workbook does not define score anchors, weighting, output JSON, model behavior, or a separate Size/Growth/Competitiveness field for all evaluators.`;

const sources = [
  {
    id: "source-workbook",
    label: "Cohort 4 - A8 scores.xlsx",
    path: "Cohort 4 - A8 scores.xlsx",
  },
  {
    id: "source-ooxml-audit",
    label: "Read-only OOXML audit",
    path: "evidence/workbook_ooxml_audit.json",
  },
  {
    id: "source-analysis-summary",
    label: "Workbook score and language summary",
    path: "evidence/analysis_summary.json",
  },
  ...(reportSql ? [{
    id: "source-report-sql",
    label: "Materialized report evidence",
    path: "evidence/report_evidence.sqlite",
    query: {
      engine: "SQLite",
      language: "SQL",
      executed_at: generatedAt,
      sql: reportSql,
      description: "Selected the final reviewed chart and table rows from the SQLite evidence snapshot after deterministic workbook extraction and normalization.",
      filters: [
        "All report datasets preserved in source order",
        "Common-score comparisons use the eight criteria shared by all evaluators",
        "No individual usernames or full feedback comments exposed in report datasets",
      ],
      metric_definitions: [
        "Score share: rating count divided by all entered score cells for that evaluator.",
        "Generic opening rate: share of nonblank comments beginning with a predeclared generic praise/project phrase.",
        "Pairwise team-mean correlation: Pearson correlation of the same 50 teams using the eight common score fields.",
      ],
      tables_used: Object.keys(materializedDatasets ?? {}),
    },
  }] : []),
];

const artifact = {
  surface: "report",
  manifest: {
    title,
    version: 1,
    surface: "report",
    description: "Technical audit of the parameters, provenance, scoring schema, prompt evidence, and model-attribution limits in the Cohort 4 A8 scoring workbook.",
    generatedAt,
    sources,
    blocks: [
      { id: "title", type: "markdown", body: `# ${title}` },
      {
        id: "technical-summary",
        type: "markdown",
        body: `## Technical summary\n\n- **No exact model or historical LLM prompt can be recovered from this file.** The workbook contains no model/provider name, prompt transcript, temperature, top-p, token limit, seed, request ID, or generation log.\n\n- **This is a static evaluator workbook, not a formula-driven model report.** It holds 50 teams, three evaluator tabs, 1,250 entered 1–5 scores, and 150 feedback comments. It contains zero formulas and no aggregate or ranking sheet.\n\n- **The embedded rubric and score-column questions are the only prompt-like instructions that can be verified.** A reproduction prompt can be reconstructed from them, but it would not be evidence of the original prompt.\n\n- **Hoss's feedback is markedly more formulaic than the other tabs, but style is not model provenance.** The pattern is consistent with possible AI assistance; it cannot identify whether AI was used, which provider/model was used, or whether a human edited the text.\n\n**Decision implication:** treat the workbook as a source of evaluator judgments, not as a reproducible AI run. Before using it as a benchmark or training/evaluation dataset, resolve the unequal 8-versus-9 scoring schema and recover original authoring history if model attribution matters.`,
      },
      { id: "headline-strip", type: "metric-strip", cardIds: ["teams", "evaluators", "scores", "comments", "formulas"] },
      {
        id: "provenance-finding",
        type: "markdown",
        body: `## The workbook does not contain the requested model-run parameters\n\n**The strongest finding is an absence of reproducibility metadata, not a hidden model configuration.** The OOXML package has no core, application, or custom document-properties files; no prompt sheet; no cell comments; no formulas; no macros; no external data connections; and no API log. The evaluator names **Fanny**, **Scott**, and **Hoss** are worksheet labels, not proof of human authorship or model identity.\n\nThe audit table separates verified facts, descriptive signals, inferences, and unknowns. “Unknown” means the parameter is not recoverable from the inspected workbook or adjacent workspace evidence—not that the parameter never existed elsewhere.`,
      },
      { id: "provenance-table-block", type: "table", tableId: "provenance-parameters", layout: "full" },
      {
        id: "score-distribution-finding",
        type: "markdown",
        sourceId: "source-report-sql",
        body: `## Evaluator calibrations differ enough to block a naive composite score\n\n**The three tabs use the same teams but not the same scoring distribution.** Fanny's mean across 400 scores is **3.02** with a standard deviation of **1.46**; Scott's mean across 450 scores is **3.68** with a standard deviation of **0.70**; Hoss's mean across 400 scores is **3.90** with a standard deviation of **0.87**.\n\nThe grouped bars show each rating's share within an evaluator. Scott never uses 1, Hoss never uses 1, while Fanny uses the full scale heavily. These are calibration differences, not evidence that one evaluator is more accurate. They mean raw averages should not be pooled until the ninth Scott-only field, weighting, and scale normalization are defined.`,
      },
      { id: "score-distribution-chart-block", type: "chart", chartId: "score-distribution", layout: "full" },
      {
        id: "evaluator-table-note",
        type: "markdown",
        sourceId: "source-report-sql",
        body: `### Exact score summaries and agreement checks\n\nThe exact lookup table preserves the denominators behind the chart. Pairwise correlations of team-level means are low (**0.078–0.280**) across the 50 teams; this describes limited alignment in relative ranking and should not be interpreted as a reliability coefficient for a formally standardized instrument.`,
      },
      { id: "evaluator-summary-table-block", type: "table", tableId: "evaluator-summary", layout: "full" },
      { id: "pairwise-table-block", type: "table", tableId: "pairwise-comparisons", layout: "full" },
      {
        id: "authorship-finding",
        type: "markdown",
        sourceId: "source-report-sql",
        body: `## Hoss is stylistically distinctive, but no model can be identified\n\n**Hoss's feedback has a repeated template-like surface:** 62% of comments start with a generic praise/project opening, 58% use the word “assignment,” and 68% use “overall.” The corresponding rates are much lower for Fanny and Scott.\n\nThis is useful as a flag for provenance follow-up, not as a forensic classifier. A person can write formulaically, a model can produce varied prose, and either can edit the other's text. Without an original chat transcript, API log, account history, or versioned source document, model/provider/version attribution remains unknown.`,
      },
      { id: "linguistic-signals-table-block", type: "table", tableId: "linguistic-signals", layout: "full" },
      {
        id: "scope-definitions",
        type: "markdown",
        body: `## Scope and scoring definitions\n\n**Population:** 50 teams, identified by the same 50 IDs in the same order on all three evaluator tabs. IDs are not consecutive; that does not create missing rows within the workbook's selected population.\n\n**Unit of analysis:** one team–evaluator record. Each record contains rubric scores and one feedback comment.\n\n**Scale:** all observed scores are integers from 1 to 5. The workbook does not define behavioral anchors for the five values.\n\n**Schema mismatch:** Fanny and Hoss score eight fields. Scott scores those eight plus a ninth field named **Size/Growth/Competitiveness**. The workbook supplies no rule for reconciling the difference.`,
      },
      { id: "scoring-schema-table-block", type: "table", tableId: "scoring-schema", layout: "full" },
      {
        id: "rubric-intro",
        type: "markdown",
        body: `### The rubric is the only verified instruction layer\n\nThe table below transcribes every nonblank instruction line from **Rubrics!A2:B30** in source order. It defines five conceptual sections—novelty, market attractiveness, solution potential, team potential, and overall feeling—but it does not define a scoring formula, weighting, or model prompt envelope.`,
      },
      { id: "rubric-table-block", type: "table", tableId: "rubric-lines", layout: "full" },
      {
        id: "prompt-reconstruction",
        type: "markdown",
        body: `## The historical prompt is unavailable; this is the closest defensible reconstruction\n\n**The following text is a synthesized reproduction prompt, not a recovered historical prompt.** It preserves the common eight score fields and the free-text feedback requirement while making the Thailand context explicit. It deliberately flags the Scott-only ninth field and the missing score anchors.\n\n\`\`\`text\n${reconstructedPrompt}\n\`\`\`\n\nA production LLM prompt would still need an input contract, output schema, evidence/citation rules, refusal behavior, language policy, handling of missing slides, and a fixed model configuration. None of those are present here.`,
      },
      {
        id: "methodology",
        type: "markdown",
        body: `## Methodology: read-only package audit plus descriptive checks\n\n1. Computed a SHA-256 digest of the source workbook.\n2. Inspected the XLSX as an OOXML ZIP package: workbook relationships, all worksheet cells, shared strings, formulas, document properties, styles, hyperlinks, drawings, macros, external links, and hidden-sheet state.\n3. Exported the four observed cell grids to reviewable CSV evidence without modifying the source workbook.\n4. Normalized the three evaluator tabs, verified team/ID alignment, checked score bounds and blanks, summarized distributions, and compared the eight common criteria.\n5. Counted a predeclared set of surface-language patterns to describe—not classify—the feedback style.\n\nThe preferred spreadsheet inspection library was unavailable in this runtime. Because this was a read-only audit and no workbook was authored or modified, extraction used Python's standard ZIP, XML, CSV, and statistics modules. The source workbook remained unchanged.`,
      },
      { id: "package-inventory-table-block", type: "table", tableId: "package-inventory", layout: "full" },
      {
        id: "limitations",
        type: "markdown",
        body: `## Limitations, uncertainty, and robustness checks\n\n- **A later export can erase provenance.** Missing document properties prove only that this copy does not contain them; the original online spreadsheet or earlier file may have version history.\n\n- **Style is non-identifying.** Formulaic language can motivate follow-up, but it cannot prove AI use or name a model. No external AI detector was used.\n\n- **Filesystem times describe this local copy.** They are not reliable creation times for the original workbook or feedback. ZIP timestamps have no timezone.\n\n- **The workbook is not self-aggregating.** Any downstream total, ranking, normalization, or evaluator weighting would be an external transformation and must be documented separately.\n\n- **Scott's ninth score changes denominators.** Cross-evaluator comparison in this report uses the eight shared criteria; Scott's extra field is included only in Scott's all-score distribution and explicitly disclosed.\n\n- **Adjacent workspace search found no file that records this workbook's exact historical prompt or model.** Other LLM pilot prompts in the workspace are separate later workflows and are not attributed to this workbook.`,
      },
      {
        id: "recommended-next-steps",
        type: "markdown",
        body: `## Recommended next steps\n\n1. **Recover the original spreadsheet history.** Locate the native online sheet or earlier workbook and inspect version history, ownership, cell edit history, and export activity.\n\n2. **Ask each evaluator directly.** Confirm whether Fanny, Scott, or Hoss used an LLM, which model/account/surface was used, whether text was edited, and whether scores were also model-generated.\n\n3. **Request primary provenance artifacts.** Preserve chat transcripts, API request/response JSON, prompt templates, provider/model versions, timestamps, request IDs, and the exact input deck hashes.\n\n4. **Resolve the scoring contract.** Decide whether Size/Growth/Competitiveness is a separate ninth criterion, a subcomponent of market attractiveness, or an accidental duplicate; then define weights and 1–5 anchors.\n\n5. **For any new automated report, log a reproducibility manifest** containing model provider and immutable version, system/developer/user prompts, temperature, top-p, max output tokens, seed where supported, tool configuration, code commit, input hashes, output schema version, and run timestamps.\n\n6. **Do not train or benchmark on assumed authorship.** Label Hoss as “provenance unknown / possible AI assistance” until primary evidence is recovered.`,
      },
      {
        id: "further-questions",
        type: "markdown",
        body: `## Further questions\n\n- Is **Hoss** a person, an evaluator alias, or a label for an AI-assisted workflow?\n\n- Does the original native spreadsheet still exist with version history?\n\n- Was the Hoss feedback generated in one batch, and were the numeric scores generated at the same time as the comments?\n\n- Which score schema is authoritative: the eight common fields or Scott's nine-field version?\n\n- Should evaluator differences be preserved as separate judgments, normalized, or combined under an explicit weighting rule?`,
      },
    ],
    cards: [
      {
        id: "teams",
        description: "The same 50 teams appear on all three evaluator tabs.",
        dataset: "headline_metrics",
        sourceId: "source-report-sql",
        metrics: [{ label: "Teams", field: "teams", format: "number" }],
      },
      {
        id: "evaluators",
        description: "Visible evaluator tabs: Fanny, Scott, and Hoss.",
        dataset: "headline_metrics",
        sourceId: "source-workbook",
        metrics: [{ label: "Evaluator tabs", field: "evaluators", format: "number" }],
      },
      {
        id: "scores",
        description: "All entered score cells across the three evaluator tabs.",
        dataset: "headline_metrics",
        sourceId: "source-analysis-summary",
        metrics: [{ label: "Numeric scores", field: "score_cells", format: "number" }],
      },
      {
        id: "comments",
        description: "One nonblank feedback comment per evaluator record.",
        dataset: "headline_metrics",
        sourceId: "source-analysis-summary",
        metrics: [{ label: "Feedback comments", field: "comments", format: "number" }],
      },
      {
        id: "formulas",
        description: "No worksheet cell contains an OOXML formula element.",
        dataset: "headline_metrics",
        sourceId: "source-report-sql",
        metrics: [{ label: "Formulas", field: "formulas", format: "number" }],
      },
    ],
    charts: [
      {
        id: "score-distribution",
        title: "Score distribution by evaluator",
        subtitle: "Share of all entered numeric scores; Scott has nine fields per team, Fanny and Hoss eight",
        showDescription: true,
        intent: "comparison",
        question: "How differently did the evaluators use the 1–5 score scale?",
        rationale: "Grouped bars compare the full five-point distribution while normalizing unequal score-cell denominators.",
        comparisonContext: {
          denominator: "All entered numeric score cells within evaluator",
          grain: "Evaluator × rating value",
          unit: "Share of evaluator score cells",
        },
        type: "bar",
        dataset: "score_distribution",
        sourceId: "source-report-sql",
        encodings: {
          x: { field: "rating", type: "ordinal", label: "Rating" },
          y: { field: "share", type: "quantitative", format: "percent", label: "Share of scores" },
          color: { field: "evaluator", type: "nominal", label: "Evaluator" },
          tooltip: [
            { field: "evaluator", type: "nominal", label: "Evaluator" },
            { field: "rating", type: "ordinal", label: "Rating" },
            { field: "score_count", type: "quantitative", label: "Score cells" },
            { field: "total_score_cells", type: "quantitative", label: "Evaluator total" },
            { field: "share", type: "quantitative", format: "percent", label: "Share" },
          ],
        },
        xAxisTitle: "Rating value",
        yAxisTitle: "Share of entered scores",
        valueFormat: "percent",
        layout: "full",
        labels: { values: "all" },
        legend: { position: "bottom", sort: "spec", title: "Evaluator" },
        maxRows: 15,
        palette: { kind: "categorical", name: "blue-orange" },
        settings: { groupMode: "grouped", categoryLabelPolicy: "wrap", showValues: true, sort: "none" },
        surface: { surface: "card", viewMode: "both" },
      },
    ],
    tables: [
      {
        id: "provenance-parameters",
        title: "Recovered parameters and evidence status",
        subtitle: "Verified, inferred, unresolved, and absent fields from the workbook and adjacent evidence",
        showDescription: true,
        dataset: "provenance_parameters",
        defaultSort: { field: "order", direction: "asc" },
        density: "dense",
        sourceId: "source-report-sql",
        layout: "full",
        columns: [
          { field: "order", label: "#", format: "number" },
          { field: "parameter", label: "Parameter", type: "text" },
          { field: "status", label: "Status", type: "text" },
          { field: "recovered_value", label: "Recovered value", type: "text" },
          { field: "evidence", label: "Evidence / interpretation", type: "text" },
          { field: "confidence", label: "Confidence", type: "text" },
        ],
      },
      {
        id: "evaluator-summary",
        title: "Evaluator score summaries",
        subtitle: "All entered numeric fields within each evaluator tab",
        showDescription: true,
        dataset: "evaluator_summary",
        defaultSort: { field: "mean_score", direction: "desc" },
        density: "spacious",
        sourceId: "source-report-sql",
        layout: "full",
        columns: [
          { field: "evaluator", label: "Evaluator", type: "text" },
          { field: "teams", label: "Teams", format: "number" },
          { field: "criteria_per_team", label: "Score fields", format: "number" },
          { field: "score_cells", label: "Score cells", format: "number" },
          { field: "mean_score", label: "Mean", format: "number" },
          { field: "median_score", label: "Median", format: "number" },
          { field: "population_sd", label: "Population SD", format: "number" },
          { field: "minimum_score", label: "Min", format: "number" },
          { field: "maximum_score", label: "Max", format: "number" },
        ],
      },
      {
        id: "pairwise-comparisons",
        title: "Pairwise alignment on the eight common criteria",
        subtitle: "Team-level mean scores across the same 50 teams; descriptive, not a formal reliability estimate",
        showDescription: true,
        dataset: "pairwise_comparisons",
        defaultSort: { field: "correlation_of_team_mean_scores", direction: "desc" },
        density: "spacious",
        sourceId: "source-report-sql",
        layout: "full",
        columns: [
          { field: "evaluator_pair", label: "Evaluator pair", type: "text" },
          { field: "teams", label: "Teams", format: "number" },
          { field: "correlation_of_team_mean_scores", label: "Pearson correlation", format: "number" },
          { field: "mean_absolute_difference", label: "Mean absolute difference", format: "number" },
        ],
      },
      {
        id: "linguistic-signals",
        title: "Feedback-language pattern counts",
        subtitle: "Predeclared surface patterns across 50 nonblank comments per evaluator; not an AI detector",
        showDescription: true,
        dataset: "linguistic_signals",
        defaultSort: { field: "generic_opening_rate", direction: "desc" },
        density: "spacious",
        sourceId: "source-report-sql",
        layout: "full",
        columns: [
          { field: "evaluator", label: "Evaluator", type: "text" },
          { field: "comments", label: "Comments", format: "number" },
          { field: "average_words", label: "Average words", format: "number" },
          { field: "generic_opening_count", label: "Generic openings", format: "number" },
          { field: "generic_opening_rate", label: "Generic-opening rate", format: "percent" },
          { field: "assignment_mention_count", label: "‘Assignment’ mentions", format: "number" },
          { field: "assignment_mention_rate", label: "‘Assignment’ rate", format: "percent" },
          { field: "overall_mention_count", label: "‘Overall’ mentions", format: "number" },
          { field: "overall_mention_rate", label: "‘Overall’ rate", format: "percent" },
        ],
      },
      {
        id: "scoring-schema",
        title: "Exact score-field schema",
        subtitle: "Workbook wording and cell locations; Scott alone has a ninth numeric field",
        showDescription: true,
        dataset: "scoring_schema",
        defaultSort: { field: "criterion", direction: "asc" },
        density: "dense",
        sourceId: "source-report-sql",
        layout: "full",
        columns: [
          { field: "criterion", label: "Normalized criterion", type: "text" },
          { field: "inclusion", label: "Included for", type: "text" },
          { field: "fanny_hoss_cell", label: "Fanny/Hoss cell", type: "text" },
          { field: "fanny_hoss_wording", label: "Fanny/Hoss exact wording", type: "text" },
          { field: "scott_cell", label: "Scott cell", type: "text" },
          { field: "scott_wording", label: "Scott exact wording", type: "text" },
        ],
      },
      {
        id: "rubric-lines",
        title: "Exact rubric instruction lines",
        subtitle: "Every nonblank instruction in Rubrics!A2:B30, preserved in source order",
        showDescription: true,
        dataset: "rubric_lines",
        defaultSort: { field: "order", direction: "asc" },
        density: "dense",
        sourceId: "source-report-sql",
        layout: "full",
        columns: [
          { field: "order", label: "#", format: "number" },
          { field: "section", label: "Rubric section", type: "text" },
          { field: "source_cell", label: "Cell", type: "text" },
          { field: "instruction", label: "Exact instruction", type: "text" },
        ],
      },
      {
        id: "package-inventory",
        title: "Worksheet-level package inventory",
        subtitle: "Observed ranges and embedded worksheet features in the audited XLSX copy",
        showDescription: true,
        dataset: "package_inventory",
        defaultSort: { field: "sheet", direction: "asc" },
        density: "spacious",
        sourceId: "source-report-sql",
        layout: "full",
        columns: [
          { field: "sheet", label: "Sheet", type: "text" },
          { field: "state", label: "State", type: "text" },
          { field: "observed_range", label: "Observed range", type: "text" },
          { field: "physical_cells", label: "Physical cells", format: "number" },
          { field: "nonblank_cells", label: "Nonblank cells", format: "number" },
          { field: "formulas", label: "Formulas", format: "number" },
          { field: "merged_ranges", label: "Merged ranges", type: "text" },
          { field: "hyperlinks", label: "Hyperlinks", format: "number" },
          { field: "data_validations", label: "Data validations", format: "number" },
          { field: "conditional_format_blocks", label: "Conditional-format blocks", format: "number" },
        ],
      },
    ],
  },
  snapshot: {
    version: 1,
    status: "ready",
    generatedAt,
    datasets: {
      headline_metrics: headlineMetrics,
      score_distribution: scoreDistribution,
      evaluator_summary: evaluatorSummary,
      pairwise_comparisons: pairwiseComparisons,
      linguistic_signals: linguisticSignals,
      scoring_schema: scoringSchema,
      rubric_lines: rubricLines,
      provenance_parameters: provenanceParameters,
      package_inventory: packageInventory,
    },
  },
  sources,
};

// File-backed provenance is carried by report tables/charts. The current
// artifact validator requires SQL provenance for metric cards, so omit the
// optional metric strip rather than misrepresenting this file-based audit as SQL.
artifact.manifest.blocks = artifact.manifest.blocks.filter((block) => block.id !== "headline-strip");
artifact.manifest.cards = [];
delete artifact.snapshot.datasets.headline_metrics;
if (materializedDatasets) artifact.snapshot.datasets = materializedDatasets;

await fs.writeFile(path.join(reportDir, "artifact.json"), `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
console.log(JSON.stringify({
  artifact: path.join(reportDir, "artifact.json"),
  blocks: artifact.manifest.blocks.length,
  cards: artifact.manifest.cards.length,
  charts: artifact.manifest.charts.length,
  tables: artifact.manifest.tables.length,
  datasets: Object.fromEntries(Object.entries(artifact.snapshot.datasets).map(([key, rows]) => [key, rows.length])),
}, null, 2));
