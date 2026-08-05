import fs from "node:fs/promises";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "../../../../..");
const reviewRoot = process.env.TRIEVAL_COHORT_REVIEW_ROOT
  ? path.resolve(process.env.TRIEVAL_COHORT_REVIEW_ROOT)
  : path.join(repoRoot, "data/interim/a5-a8/cohort-evaluation/work-results-review");
const auditDataDir = path.join(reviewRoot, "audit-data");
const reportDir = path.join(reviewRoot, "audit-report");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  const [headers, ...data] = rows.filter((item) => item.some(Boolean));
  return data.map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
  );
}

const audit = JSON.parse(
  await fs.readFile(path.join(auditDataDir, "audit-summary.json"), "utf8"),
);
const panelRows = parseCsv(
  await fs.readFile(path.join(auditDataDir, "panel-variance.csv"), "utf8"),
).map((row) => ({
  team_name: row.team_name,
  version: row.version,
  panel_score: Number(row.panel_score),
  judge_range: Number(row.judge_range),
  judge_population_sd: Number(row.judge_population_sd),
  max_rubric_range: Number(row.max_rubric_range),
  judge_scores: row.judge_scores,
}));

const rangeBins = [
  { label: "0.0–0.9", minimum: 0, maximum: 1 },
  { label: "1.0–1.9", minimum: 1, maximum: 2 },
  { label: "2.0–2.9", minimum: 2, maximum: 3 },
  { label: "3.0–3.9", minimum: 3, maximum: 4 },
  { label: "4.0–4.9", minimum: 4, maximum: 5 },
].map((bin, index) => ({
  range_band: bin.label,
  order: index + 1,
  panel_count: panelRows.filter(
    (row) => row.judge_range >= bin.minimum && row.judge_range < bin.maximum,
  ).length,
}));

const evidenceSignals = [
  {
    signal: "Same reason across all 3 judges",
    share: 100,
    order: 1,
  },
  {
    signal: "Same slide refs across all 3 judges",
    share: 100,
    order: 2,
  },
  {
    signal: "Judge score spread ≤ 0.5",
    share: Number(
      (
        (audit.variance.at_most_half_point_spread_subcriteria / 1014) *
        100
      ).toFixed(1),
    ),
    order: 3,
  },
  {
    signal: "Template evidence reason",
    share: Number((audit.evidence_quality.reason_template_share * 100).toFixed(1)),
    order: 4,
  },
  {
    signal: "All 3 judges gave same score",
    share: Number(
      ((audit.variance.identical_three_judge_subcriteria / 1014) * 100).toFixed(1),
    ),
    order: 5,
  },
];

const pilotRows = [
  {
    comparison: "Davoy A5 panel",
    pilot_score: audit.prior_pilot_comparison.panel_scores.pilot_a5,
    work_score: audit.prior_pilot_comparison.panel_scores.work_a5,
    difference: audit.prior_pilot_comparison.panel_scores.difference_a5,
  },
  {
    comparison: "Davoy A8 panel",
    pilot_score: audit.prior_pilot_comparison.panel_scores.pilot_a8,
    work_score: audit.prior_pilot_comparison.panel_scores.work_a8,
    difference: audit.prior_pilot_comparison.panel_scores.difference_a8,
  },
  {
    comparison: "Davoy A8 — J110, same judge/PDF",
    pilot_score: audit.prior_pilot_comparison.same_judge_same_pdf_a8.pilot_score,
    work_score: audit.prior_pilot_comparison.same_judge_same_pdf_a8.work_score,
    difference: audit.prior_pilot_comparison.same_judge_same_pdf_a8.difference,
  },
];

const highestVariance = [...panelRows]
  .sort((a, b) => b.judge_range - a.judge_range || a.team_name.localeCompare(b.team_name))
  .slice(0, 12);

const validationRows = [
  {
    area: "Archive and counts",
    status: "Pass",
    detail: "39 teams, 78 PDFs, 234 assignments, 1,170 rubric cells, and 3,042 subcriteria.",
    priority: 1,
  },
  {
    area: "Judge assignment algorithm",
    status: "Pass",
    detail: "All 234 assignments reproduce from the fixed seed; no same-team A5/A8 judge overlap.",
    priority: 2,
  },
  {
    area: "Source identity and quotations",
    status: "Pass with limitation",
    detail:
      "All 78 local PDF hashes match. Extracted-text snippets occur in the matching PDF, but page-level visual interpretation was not proven.",
    priority: 3,
  },
  {
    area: "Scoring arithmetic",
    status: "Minor warning",
    detail:
      "54 rubric cells differ by 0.1 under half-up versus half-even tie rounding; downstream submitted calculations are internally consistent.",
    priority: 4,
  },
  {
    area: "Independent judge reasoning",
    status: "Fail",
    detail:
      "Every one of 1,014 subcriterion panels reused the same reason and slide references for all three judges.",
    priority: 5,
  },
  {
    area: "Variance / persona differentiation",
    status: "Fail",
    detail:
      "Median three-judge range is 1.6 points; 90.8% of subcriteria keep all judges within 0.5 points.",
    priority: 6,
  },
  {
    area: "Pilot reproducibility",
    status: "Fail",
    detail:
      "The same A8 PDF and judge J110 scored 47.54 in the pilot and 61.76 here, a +14.22-point difference.",
    priority: 7,
  },
  {
    area: "Model verification",
    status: "Unverified",
    detail: "The run records user_configured_unverified, so the active Terra model cannot be independently confirmed.",
    priority: 8,
  },
];

const generatedAt = new Date().toISOString();
const artifact = {
  surface: "report",
  manifest: {
    version: 1,
    surface: "report",
    title: "Audit of Cohort A5/A8 Evaluation Results",
    description:
      "Independent audit of archive completeness, scoring arithmetic, inter-judge variance, evidence reuse, source-PDF quotation presence, workbook structure, and pilot reproducibility.",
    generatedAt,
    cards: [
      {
        id: "verdict",
        description:
          "The archive is structurally complete, but the grades are not reliable enough for submission as independent three-judge evaluations.",
        dataset: "summary",
        sourceId: "audit_analysis",
        metrics: [
          { label: "Verdict", field: "verdict", format: "text" },
          { label: "Structural errors", field: "structural_errors", format: "number" },
        ],
      },
      {
        id: "judge_variance",
        description:
          "Median max-minus-min overall score across each three-judge panel.",
        dataset: "summary",
        sourceId: "audit_analysis",
        metrics: [
          { label: "Median judge range", field: "median_judge_range", format: "number" },
          { label: "Panels under 2 points", field: "panels_under_two", format: "number" },
        ],
      },
      {
        id: "evidence_reuse",
        description:
          "Share of team/version/subcriterion groups with identical reasons across all three judges.",
        dataset: "summary",
        sourceId: "audit_analysis",
        metrics: [
          {
            label: "Identical three-judge reasons",
            field: "identical_reason_share",
            format: "percent",
          },
          {
            label: "Template reason share",
            field: "template_reason_share",
            format: "percent",
          },
        ],
      },
      {
        id: "pilot_gap",
        description:
          "Difference for judge J110 on the exact same Davoy A8 PDF between the valid pilot and submitted Work output.",
        dataset: "summary",
        sourceId: "pilot_comparison",
        metrics: [
          { label: "Same-judge pilot gap", field: "pilot_same_judge_gap", format: "number" },
          { label: "PDF hash match", field: "pilot_pdf_hash_match", format: "text" },
        ],
      },
    ],
    charts: [
      {
        id: "range_distribution",
        title: "Three-judge overall score range across 78 panels",
        subtitle:
          "Most panels are tightly compressed; no panel reaches the prompt’s 10-point disagreement threshold.",
        type: "bar",
        dataset: "range_bins",
        sourceId: "audit_analysis",
        encodings: {
          x: {
            field: "range_band",
            type: "ordinal",
            label: "Judge range (points)",
          },
          y: {
            field: "panel_count",
            type: "quantitative",
            label: "Panel count",
            format: "number",
          },
          tooltip: [
            { field: "panel_count", type: "quantitative", label: "Panels", format: "number" },
          ],
        },
        valueFormat: "number",
        layout: "full",
      },
      {
        id: "evidence_signals",
        title: "Signals of judge-output reuse",
        subtitle:
          "Reasons and citations are identical across judges even when persona labels and scores change.",
        type: "bar",
        dataset: "evidence_signals",
        sourceId: "audit_analysis",
        encodings: {
          x: {
            field: "signal",
            type: "ordinal",
            label: "Audit signal",
          },
          y: {
            field: "share",
            type: "quantitative",
            label: "Share of audited groups (%)",
            format: "number",
          },
          tooltip: [
            { field: "share", type: "quantitative", label: "Share (%)", format: "number" },
          ],
        },
        valueFormat: "number",
        layout: "full",
      },
    ],
    tables: [
      {
        id: "pilot_reproducibility",
        title: "Davoy pilot reproducibility comparison",
        subtitle:
          "Both runs used the same source hashes; the same-judge A8 comparison isolates more than panel composition.",
        dataset: "pilot_comparison",
        sourceId: "pilot_comparison",
        defaultSort: { field: "difference", direction: "desc" },
        density: "dense",
        layout: "full",
        columns: [
          { field: "comparison", label: "Comparison", type: "text" },
          { field: "pilot_score", label: "Pilot score", format: "number" },
          { field: "work_score", label: "Work score", format: "number" },
          { field: "difference", label: "Difference", format: "number", movement: true },
        ],
      },
      {
        id: "validation_summary",
        title: "Validation summary",
        subtitle:
          "Structural passes do not compensate for failed independence and reproducibility checks.",
        dataset: "validation_summary",
        sourceId: "audit_analysis",
        defaultSort: { field: "priority", direction: "asc" },
        density: "spacious",
        layout: "full",
        columns: [
          { field: "area", label: "Area", type: "text" },
          { field: "status", label: "Status", type: "text" },
          { field: "detail", label: "Audit finding", type: "text" },
          { field: "priority", label: "Order", format: "number" },
        ],
      },
      {
        id: "highest_variance",
        title: "Panels with the highest submitted judge variance",
        subtitle:
          "Even the highest overall judge range is only 4.6 points.",
        dataset: "highest_variance",
        sourceId: "audit_analysis",
        defaultSort: { field: "judge_range", direction: "desc" },
        density: "dense",
        layout: "full",
        columns: [
          { field: "team_name", label: "Team", type: "text" },
          { field: "version", label: "Version", type: "text" },
          { field: "panel_score", label: "Panel score", format: "number" },
          { field: "judge_range", label: "Judge range", format: "number" },
          { field: "judge_population_sd", label: "Population SD", format: "number" },
          { field: "max_rubric_range", label: "Max rubric range", format: "number" },
        ],
      },
    ],
    sources: [
      {
        id: "submitted_results",
        label: "Submitted Cohort A5/A8 result archive",
        path: "cohort-a5-a8-evaluation-results.zip",
      },
      {
        id: "audit_analysis",
        label: "Recomputed audit summary and variance extracts",
        path: "audit-data/audit-summary.json",
        query: {
          engine: "DuckDB",
          language: "sql",
          sql: "SELECT * FROM read_json_auto('audit-data/audit-summary.json')",
          description:
            "Loads the canonical audit output produced by the deterministic Node audit script. Report datasets are bounded projections of this JSON plus panel-variance.csv.",
          tables_used: ["audit-data/audit-summary.json", "audit-data/panel-variance.csv"],
          filters: [
            "All 39 teams and both submitted versions",
            "All 234 judge-deck rows and 3,042 subcriterion rows",
          ],
          metric_definitions: [
            "Judge range: maximum minus minimum judge-overall score among the three submitted judges for one team/version.",
            "Population SD: square root of the mean squared deviation across the three submitted judge-overall scores.",
            "Evidence reuse share: audited team/version/subcriterion groups whose three exact text values are identical.",
          ],
        },
      },
      {
        id: "source_pdfs",
        label: "Original A5 and A8 PDFs",
        path: "pitch_deck_pdf_evaluation_workspace/A5-and-A8",
      },
      {
        id: "pilot_comparison",
        label: "Prior validated Davoy two-deck pilot",
        path: "reports/cohort-a5-a8/pilot-results.json",
        query: {
          engine: "DuckDB",
          language: "sql",
          sql: "SELECT * FROM read_json_auto('reports/cohort-a5-a8/pilot-results.json')",
          description:
            "Loads the prior validated Davoy Terra-medium pilot used for the same-source and same-judge reproducibility comparison.",
          tables_used: ["reports/cohort-a5-a8/pilot-results.json"],
          filters: ["Davoy Tech A5 and A8 only", "Exact source SHA-256 match required"],
          metric_definitions: [
            "Same-judge difference: submitted Work score minus prior pilot score for judge J110 on the identical Davoy A8 PDF.",
          ],
        },
      },
    ],
    blocks: [
      {
        id: "title",
        type: "markdown",
        body: "# Audit of Cohort A5/A8 Evaluation Results",
      },
      {
        id: "technical_summary",
        type: "markdown",
        sourceId: "audit_analysis",
        body:
          "## Technical Summary\n\n**Verdict: needs revision; do not submit these scores as final three-judge evaluations.** The archive is structurally complete and the source quotations are real, but every judge panel reuses the same evidence reason and slide references. Combined with highly compressed scores and a +14.22-point same-judge pilot discrepancy, the output does not support the required claim of independent judge review.",
      },
      {
        id: "headline_metrics",
        type: "metric-strip",
        cardIds: ["verdict", "judge_variance", "evidence_reuse", "pilot_gap"],
        layout: "full",
      },
      {
        id: "structural_finding",
        type: "markdown",
        sourceId: "audit_analysis",
        body:
          "## The archive is structurally complete\n\nThe audit independently confirms **39 teams, 78 PDFs, 234 judge assignments, 1,170 judge-rubric cells, and 3,042 subcriterion scores**. All assignments reproduce from the fixed SHA-256 seed, each team uses six distinct judges across A5/A8, all local PDF hashes match, and the submitted CSV/XLSX files are readable. These checks show that the batch was assembled consistently; they do not prove evaluation depth.",
      },
      {
        id: "variance_finding",
        type: "markdown",
        sourceId: "audit_analysis",
        body:
          "## Judge variance is unusually compressed\n\nThe median three-judge overall range is **1.6 points** on a 100-point scale. **44 of 78 panels** have a range below 2 points, and the maximum is only **4.6**. At subcriterion level, **921 of 1,014 groups (90.8%)** keep all three judges within 0.5 points; **315 groups (31.1%)** give all three judges the exact same score.",
      },
      {
        id: "variance_chart_block",
        type: "chart",
        chartId: "range_distribution",
        layout: "full",
      },
      {
        id: "evidence_finding",
        type: "markdown",
        sourceId: "audit_analysis",
        body:
          "## The three judges did not produce independent evidence reasoning\n\nFor **all 1,014 team/version/subcriterion groups**, the three judges use exactly the same evidence reason and exactly the same slide references. **86.1%** of subcriterion reasons follow one canonical sentence template, and the supposedly visual grounding field is the same generic sentence in all **3,042 rows**. Persona differences appear mainly as labels and small score offsets, not distinct investment reasoning.",
      },
      {
        id: "evidence_chart_block",
        type: "chart",
        chartId: "evidence_signals",
        layout: "full",
      },
      {
        id: "source_check",
        type: "markdown",
        sourceId: "source_pdfs",
        body:
          "## The output did read deck text, but visual review is not demonstrated\n\nLocal extraction reopened all **78 source PDFs** with matching hashes. All **5,151 cited slide snippets** and **2,619 quoted reason snippets** were found somewhere in the corresponding PDF text after normalization. This supports that the run ingested the documents. It does not verify page-level placement, charts, layout, or visual interpretation; the identical generic visual-grounding sentence provides no auditable visual evidence.",
      },
      {
        id: "pilot_finding",
        type: "markdown",
        sourceId: "pilot_comparison",
        body:
          "## The submitted scores do not reproduce the prior valid pilot\n\nFor Davoy, the submitted Work output is **13.01 points higher on A5** and **14.03 points higher on A8** than the validated Terra-medium pilot. More importantly, judge **J110** evaluated the exact same A8 PDF in both runs and moved from **47.54 to 61.76**, a **+14.22-point** shift. Different panel composition cannot explain this same-judge comparison.",
      },
      {
        id: "pilot_table_block",
        type: "table",
        tableId: "pilot_reproducibility",
        layout: "full",
      },
      {
        id: "scope_data",
        type: "markdown",
        sourceId: "audit_analysis",
        body:
          "## Scope, Data, and Definitions\n\nThe audit covers the uploaded final archive, its CSV/JSON/XLSX deliverables, the 78 matching local PDFs, and the prior Davoy pilot. **Judge range** is max minus min of the three judge-overall scores for one team/version. **Population SD** uses the three submitted judge scores. Evidence-reuse statistics compare the three judges within the same team/version/subcriterion.",
      },
      {
        id: "methodology",
        type: "markdown",
        sourceId: "audit_analysis",
        body:
          "## Methodology\n\nThe audit safely extracted the archive; reproduced the seeded assignment algorithm; checked unique keys, counts, score ranges, weights, pass flags, and votes; recalculated rubric and judge totals; recomputed panel variance; measured exact evidence and citation reuse; verified final-file hashes; reopened all source PDFs for text extraction; checked cited snippets against the matching deck; inspected workbook sheet topology; and compared Davoy with the prior validated pilot.",
      },
      {
        id: "validation_table_block",
        type: "table",
        tableId: "validation_summary",
        layout: "full",
      },
      {
        id: "limitations",
        type: "markdown",
        sourceId: "audit_analysis",
        body:
          "## Limitations and Robustness\n\nThe archive records the selected model as `user_configured_unverified`; the active GPT-5.6 Terra medium model cannot be independently confirmed. The ZIP contains only final outputs, not the requested per-cell files, checkpoints, or timing log. A start timestamp is absent. PDF text extraction verifies quotation presence at the deck level, not visual/page-level interpretation. The workbook is a valid 12-sheet XLSX, but all result cells are static values rather than formulas. Fifty-four rubric totals differ by 0.1 under half-up versus half-even tie rounding; this does not drive the reliability verdict.",
      },
      {
        id: "recommendations",
        type: "markdown",
        sourceId: "audit_analysis",
        body:
          "## Recommended Next Steps\n\n1. **Do not submit the current scores as final.** Keep the verified pairings, assignments, source hashes, and workbook layout.\n2. **Re-run scoring with genuinely isolated judge contexts.** Each judge must receive the PDF, one persona, and the rubric without seeing another judge’s evidence or score.\n3. **Require judge-specific visual grounding.** Reject a unit when its reason or citations exactly match another judge for the same subcriterion unless a human reviewer explicitly accepts the duplication.\n4. **Add a calibration gate.** Re-evaluate Davoy A8 with J110 and require the result to fall within a pre-agreed tolerance of the validated pilot before launching the full batch.\n5. **Persist timing and atomic outputs.** Preserve the 1,170 cell files, model metadata, start/end timestamps, retry records, and validation results in the submitted audit package.",
      },
      {
        id: "further_questions",
        type: "markdown",
        body:
          "## Further Questions\n\n- Did GPT Work explicitly parallelize independent Terra contexts, or did it synthesize all three judges in one context?\n- Can Work export the missing `working/cells/`, checkpoint, and task-timing artifacts?\n- What score tolerance should define an acceptable pilot reproduction before the full rerun?",
      },
      {
        id: "highest_variance_table_block",
        type: "table",
        tableId: "highest_variance",
        layout: "full",
      },
    ],
  },
  snapshot: {
    version: 1,
    generatedAt,
    status: "ready",
    datasets: {
      summary: [
        {
          verdict: "Needs revision",
          structural_errors: audit.overall.structural_error_count,
          median_judge_range: audit.variance.panel_judge_ranges.median,
          panels_under_two: audit.variance.panels_below_two_point_range,
          identical_reason_share: 1,
          template_reason_share: audit.evidence_quality.reason_template_share,
          pilot_same_judge_gap:
            audit.prior_pilot_comparison.same_judge_same_pdf_a8.difference,
          pilot_pdf_hash_match:
            audit.prior_pilot_comparison.source_hashes_match.a8 ? "Yes" : "No",
        },
      ],
      range_bins: rangeBins,
      evidence_signals: evidenceSignals,
      pilot_comparison: pilotRows,
      validation_summary: validationRows,
      highest_variance: highestVariance,
    },
  },
  sources: [
    {
      id: "submitted_results",
      label: "Submitted Cohort A5/A8 result archive",
      path: "cohort-a5-a8-evaluation-results.zip",
    },
    {
      id: "audit_analysis",
      label: "Recomputed audit summary and variance extracts",
      path: "audit-data/audit-summary.json",
      query: {
        engine: "DuckDB",
        language: "sql",
        sql: "SELECT * FROM read_json_auto('audit-data/audit-summary.json')",
        description:
          "Loads the canonical audit output produced by the deterministic Node audit script. Report datasets are bounded projections of this JSON plus panel-variance.csv.",
        tables_used: ["audit-data/audit-summary.json", "audit-data/panel-variance.csv"],
        filters: [
          "All 39 teams and both submitted versions",
          "All 234 judge-deck rows and 3,042 subcriterion rows",
        ],
        metric_definitions: [
          "Judge range: maximum minus minimum judge-overall score among the three submitted judges for one team/version.",
          "Population SD: square root of the mean squared deviation across the three submitted judge-overall scores.",
          "Evidence reuse share: audited team/version/subcriterion groups whose three exact text values are identical.",
        ],
      },
    },
    {
      id: "source_pdfs",
      label: "Original A5 and A8 PDFs",
      path: "pitch_deck_pdf_evaluation_workspace/A5-and-A8",
    },
    {
      id: "pilot_comparison",
      label: "Prior validated Davoy two-deck pilot",
      path: "reports/cohort-a5-a8/pilot-results.json",
      query: {
        engine: "DuckDB",
        language: "sql",
        sql: "SELECT * FROM read_json_auto('reports/cohort-a5-a8/pilot-results.json')",
        description:
          "Loads the prior validated Davoy Terra-medium pilot used for the same-source and same-judge reproducibility comparison.",
        tables_used: ["reports/cohort-a5-a8/pilot-results.json"],
        filters: ["Davoy Tech A5 and A8 only", "Exact source SHA-256 match required"],
        metric_definitions: [
          "Same-judge difference: submitted Work score minus prior pilot score for judge J110 on the identical Davoy A8 PDF.",
        ],
      },
    },
  ],
};

await fs.mkdir(reportDir, { recursive: true });
await fs.writeFile(path.join(reportDir, "artifact.json"), `${JSON.stringify(artifact, null, 2)}\n`);
console.log(
  JSON.stringify({
    output: path.join(reportDir, "artifact.json"),
    datasets: Object.fromEntries(
      Object.entries(artifact.snapshot.datasets).map(([key, rows]) => [key, rows.length]),
    ),
    blocks: artifact.manifest.blocks.length,
    charts: artifact.manifest.charts.length,
    tables: artifact.manifest.tables.length,
  }),
);
