import fs from "node:fs";
import path from "node:path";

const [metricsPath, outputPath] = process.argv.slice(2);
if (!metricsPath || !outputPath) {
  throw new Error(
    "Usage: node scripts/build-full-study-report-artifact.mjs VALIDATED_METRICS_JSON OUTPUT_ARTIFACT_JSON",
  );
}

const metrics = JSON.parse(fs.readFileSync(metricsPath, "utf8"));
const { classification, execution, population, protocol, scoring } = metrics;
const percent = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;
const points = (value) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)} pp`;
const number = (value, digits = 1) => value.toFixed(digits);
const seconds = (value) => value / 1_000;

function sqliteSource(id, label, table, sql, description, metricDefinitions = []) {
  return {
    id,
    label,
    path: "report-data.sqlite",
    query: {
      engine: "SQLite",
      language: "SQL",
      description,
      sql,
      tables_used: [table],
      filters: ["Complete official 162-pair blind-review study; no sampling"],
      metric_definitions: metricDefinitions,
    },
  };
}

const sources = [
  {
    id: "validated_metrics",
    label: "Validated full-study metrics",
    path: "validated-study-metrics.json",
  },
  {
    id: "ai_results",
    label: "Sealed AI blind-review results",
    path: "ai-blind-162-pair-concurrency-20-run-results.json",
  },
  {
    id: "human_review",
    label: "Human blind review — Harsimran Singh",
    path: "blind-review-harsimran.csv",
  },
  {
    id: "truth_key",
    label: "Official administrative A5/A8 pair key",
    path: "admin-pair-key.csv",
  },
  sqliteSource(
    "headline_sql",
    "Headline metric snapshot",
    "headline",
    "SELECT aiAccuracy, aiAdvantage, humanAccuracy, wallMinutes, tasksPerMinute, completionRate, failures FROM headline;",
    "Returns the decision-level accuracy, execution, and completion metrics used in the KPI cards.",
    [
      "AI accuracy = 126 correct classifications / 162 official pairs.",
      "Human accuracy = 97 correct classifications / 162 official pairs.",
      "AI advantage = AI accuracy minus human accuracy on the same pairs.",
    ],
  ),
  sqliteSource(
    "accuracy_sql",
    "Classification accuracy comparison",
    "accuracy",
    "SELECT evaluator, accuracy, correct, total, lower95, upper95 FROM accuracy ORDER BY accuracy DESC;",
    "Returns evaluator accuracy and Wilson 95% interval bounds.",
    ["Accuracy = correct A8 classifications / 162 official pairs."],
  ),
  sqliteSource(
    "paired_outcomes_sql",
    "Paired correctness outcomes",
    "paired_outcomes",
    "SELECT outcome, pairs, share FROM paired_outcomes ORDER BY CASE outcome WHEN 'Both correct' THEN 1 WHEN 'AI correct; human incorrect' THEN 2 WHEN 'Human correct; AI incorrect' THEN 3 ELSE 4 END;",
    "Returns four mutually exclusive AI/human correctness outcomes.",
    ["Share = pairs in outcome / 162 official pairs."],
  ),
  sqliteSource(
    "confidence_sql",
    "AI confidence calibration",
    "confidence",
    "SELECT confidence, confidenceLevel, observedAccuracy, pairs, correct, incorrect FROM confidence ORDER BY confidenceLevel;",
    "Returns observed accuracy and pair counts for every populated AI confidence level.",
    ["Observed accuracy = correct classifications / pairs at the stated confidence level."],
  ),
  sqliteSource(
    "mean_scores_sql",
    "Mean rubric scores",
    "mean_scores",
    "SELECT dimension, evaluator, meanScore, decks FROM mean_scores ORDER BY dimension, evaluator;",
    "Returns mean 1–7 rubric score by dimension and evaluator.",
    ["Mean score = unweighted mean across 324 deck-level scores for a dimension and evaluator."],
  ),
  sqliteSource(
    "score_alignment_sql",
    "Rubric score alignment",
    "score_alignment",
    "SELECT dimension, aiMean, humanMean, aiMinusHuman, meanAbsoluteDifference, exactAgreement, withinOne, pearsonCorrelation, spearmanCorrelation FROM score_alignment ORDER BY dimension;",
    "Returns deck-level score agreement and distance metrics by rubric dimension.",
    [
      "Within-one = share of 324 paired deck scores with absolute difference no greater than one.",
      "Mean absolute difference = mean absolute AI–human score gap on the 1–7 scale.",
    ],
  ),
  sqliteSource(
    "latency_sql",
    "Task latency summary",
    "latency",
    "SELECT taskType, tasks, meanSeconds, medianSeconds, p95Seconds, maximumSeconds FROM latency ORDER BY taskType;",
    "Returns provider-reported latency summaries by task phase.",
    ["P95 uses the nearest-rank 95th percentile of completed task durations."],
  ),
];

const headline = [
  {
    aiAccuracy: classification.ai.accuracy,
    aiAdvantage: classification.pairedComparison.accuracyDifference,
    humanAccuracy: classification.human.accuracy,
    wallMinutes: execution.wallTimeMinutes,
    tasksPerMinute: execution.tasksPerMinute,
    completionRate: 1,
    failures: execution.attempts.failedTasks,
  },
];
const accuracy = [
  {
    evaluator: "AI — GPT-5.6 Terra",
    accuracy: classification.ai.accuracy,
    correct: classification.ai.correct,
    total: population.pairs,
    lower95: classification.ai.wilson95[0],
    upper95: classification.ai.wilson95[1],
  },
  {
    evaluator: "Human reviewer",
    accuracy: classification.human.accuracy,
    correct: classification.human.correct,
    total: population.pairs,
    lower95: classification.human.wilson95[0],
    upper95: classification.human.wilson95[1],
  },
];
const pairedOutcomes = [
  {
    outcome: "Both correct",
    pairs: classification.pairedComparison.bothCorrect,
    share: classification.pairedComparison.bothCorrect / population.pairs,
  },
  {
    outcome: "AI correct; human incorrect",
    pairs: classification.pairedComparison.aiOnlyCorrect,
    share: classification.pairedComparison.aiOnlyCorrect / population.pairs,
  },
  {
    outcome: "Human correct; AI incorrect",
    pairs: classification.pairedComparison.humanOnlyCorrect,
    share: classification.pairedComparison.humanOnlyCorrect / population.pairs,
  },
  {
    outcome: "Both incorrect",
    pairs: classification.pairedComparison.bothIncorrect,
    share: classification.pairedComparison.bothIncorrect / population.pairs,
  },
];
const confidence = classification.confidenceCalibration
  .filter((row) => row.pairs > 0)
  .map((row) => ({
    confidence: `${row.confidence} — ${row.label}`,
    confidenceLevel: row.confidence,
    observedAccuracy: row.observedAccuracy,
    pairs: row.pairs,
    correct: row.correct,
    incorrect: row.incorrect,
  }));
const meanScores = scoring.comparisonByDimension.flatMap((row) => [
  {
    dimension: row.dimensionLabel,
    evaluator: "AI",
    meanScore: row.aiMean,
    decks: row.deckComparisons,
  },
  {
    dimension: row.dimensionLabel,
    evaluator: "Human",
    meanScore: row.humanMean,
    decks: row.deckComparisons,
  },
]);
const scoreAlignment = scoring.comparisonByDimension.map((row) => ({
  dimension: row.dimensionLabel,
  aiMean: row.aiMean,
  humanMean: row.humanMean,
  aiMinusHuman: row.meanBiasAiMinusHuman,
  meanAbsoluteDifference: row.meanAbsoluteDifference,
  exactAgreement: row.exactAgreementRate,
  withinOne: row.withinOneRate,
  pearsonCorrelation: row.pearsonCorrelation,
  spearmanCorrelation: row.spearmanCorrelation,
}));
const latency = [
  ["All tasks", population.tasks, execution.latencyMs.all],
  ["Rubric review", population.rubricTasks, execution.latencyMs.rubric],
  ["A5/A8 classification", population.classificationTasks, execution.latencyMs.classification],
].map(([taskType, tasks, values]) => ({
  taskType,
  tasks,
  meanSeconds: seconds(values.mean),
  medianSeconds: seconds(values.p50),
  p95Seconds: seconds(values.p95),
  maximumSeconds: seconds(values.maximum),
}));

const title = "AI Blind Review: Full 162-Pair Results";
const artifact = {
  surface: "report",
  manifest: {
    version: 1,
    surface: "report",
    title,
    description:
      "Manager-ready comparison of independent AI and human A5/A8 classification and four-dimension rubric scoring.",
    generatedAt: metrics.generatedAt,
    cards: [
      {
        id: "ai_accuracy",
        description: "Correctly identified the later A8 deck across all official pairs.",
        dataset: "headline",
        sourceId: "headline_sql",
        metrics: [
          { label: "AI accuracy", field: "aiAccuracy", format: "percent" },
          { label: "vs human", field: "aiAdvantage", format: "percent", signed: true },
        ],
      },
      {
        id: "human_accuracy",
        description: "Human classification accuracy on the same 162 pairs.",
        dataset: "headline",
        sourceId: "headline_sql",
        metrics: [{ label: "Human accuracy", field: "humanAccuracy", format: "percent" }],
      },
      {
        id: "wall_time",
        description: "End-to-end experiment wall time at configured concurrency 20.",
        dataset: "headline",
        sourceId: "headline_sql",
        metrics: [
          { label: "Wall time, minutes", field: "wallMinutes", format: "number" },
          { label: "Tasks per minute", field: "tasksPerMinute", format: "number" },
        ],
      },
      {
        id: "completion",
        description: "All independent rubric and classification tasks completed on the first attempt.",
        dataset: "headline",
        sourceId: "headline_sql",
        metrics: [
          { label: "Task completion", field: "completionRate", format: "percent" },
          { label: "Failures", field: "failures", format: "number" },
        ],
      },
    ],
    charts: [
      {
        id: "accuracy_chart",
        title: "A5/A8 classification accuracy",
        subtitle: "Correct identification of the later A8 deck across all 162 official pairs.",
        type: "horizontalBar",
        dataset: "accuracy",
        sourceId: "accuracy_sql",
        intent: "comparison",
        question: "How accurately did AI and the human reviewer identify the later deck?",
        rationale: "Two horizontal bars provide the clearest zero-based comparison.",
        comparisonContext: { denominator: "162 official pairs", unit: "share correct" },
        encodings: {
          x: { field: "evaluator", type: "nominal", label: "Evaluator" },
          y: { field: "accuracy", type: "quantitative", label: "Accuracy", format: "percent" },
          tooltip: [
            { field: "correct", type: "quantitative", label: "Correct pairs" },
            { field: "total", type: "quantitative", label: "Total pairs" },
            { field: "lower95", type: "quantitative", label: "95% lower", format: "percent" },
            { field: "upper95", type: "quantitative", label: "95% upper", format: "percent" },
          ],
        },
        valueFormat: "percent",
        yAxisTitle: "Accuracy",
        layout: "full",
        palette: { kind: "sequential", name: "blue" },
        labels: { values: "all" },
        settings: { showValues: true, sort: "none" },
      },
      {
        id: "paired_outcomes_chart",
        title: "Paired correctness outcomes",
        subtitle: "Every pair is counted once; categories sum to 162 pairs.",
        type: "horizontalBar",
        dataset: "paired_outcomes",
        sourceId: "paired_outcomes_sql",
        intent: "comparison",
        question: "Where did AI and human decisions differ on the same pairs?",
        rationale: "A categorical bar chart preserves the four mutually exclusive paired outcomes.",
        comparisonContext: { denominator: "162 official pairs", unit: "pairs" },
        encodings: {
          x: { field: "outcome", type: "nominal", label: "Outcome" },
          y: { field: "pairs", type: "quantitative", label: "Pairs", format: "number" },
          tooltip: [{ field: "share", type: "quantitative", label: "Share", format: "percent" }],
        },
        valueFormat: "number",
        yAxisTitle: "Pairs",
        layout: "full",
        palette: { kind: "sequential", name: "blue" },
        labels: { values: "all" },
        settings: { showValues: true, sort: "none" },
      },
      {
        id: "confidence_chart",
        title: "Observed accuracy at each AI confidence level",
        subtitle: "Confidence 2 contains one pair; confidence 3–5 contain 39, 72, and 50 pairs.",
        type: "bar",
        dataset: "confidence",
        sourceId: "confidence_sql",
        intent: "comparison",
        question: "Does self-reported AI confidence separate stronger from weaker classifications?",
        rationale: "Ordered zero-based bars show observed accuracy across the declared confidence scale.",
        comparisonContext: { denominator: "pairs at each confidence level", unit: "share correct" },
        encodings: {
          x: { field: "confidence", type: "ordinal", label: "Confidence" },
          y: {
            field: "observedAccuracy",
            type: "quantitative",
            label: "Observed accuracy",
            format: "percent",
          },
          tooltip: [
            { field: "pairs", type: "quantitative", label: "Pairs" },
            { field: "correct", type: "quantitative", label: "Correct" },
            { field: "incorrect", type: "quantitative", label: "Incorrect" },
          ],
        },
        valueFormat: "percent",
        yAxisTitle: "Observed accuracy",
        layout: "full",
        palette: { kind: "sequential", name: "blue" },
        labels: { values: "all" },
        settings: { showValues: true, sort: "none" },
      },
      {
        id: "mean_scores_chart",
        title: "Mean rubric score by dimension and evaluator",
        subtitle: "Scores use the same 1–7 scale across all 324 decks.",
        type: "bar",
        dataset: "mean_scores",
        sourceId: "mean_scores_sql",
        intent: "comparison",
        question: "How did average AI and human scoring levels differ across dimensions?",
        rationale: "Grouped bars compare same-unit means within each of four dimensions.",
        comparisonContext: { denominator: "324 decks", unit: "mean score on 1–7 scale" },
        encodings: {
          x: { field: "dimension", type: "nominal", label: "Dimension" },
          y: { field: "meanScore", type: "quantitative", label: "Mean score", format: "number" },
          color: { field: "evaluator", type: "nominal", label: "Evaluator" },
          tooltip: [{ field: "decks", type: "quantitative", label: "Deck comparisons" }],
        },
        valueFormat: "number",
        yAxisTitle: "Mean score (1–7)",
        layout: "full",
        palette: { kind: "categorical", name: "blue-orange" },
        labels: { values: "all" },
        settings: { groupMode: "grouped", showValues: true, sort: "none" },
      },
    ],
    tables: [
      {
        id: "score_alignment_table",
        title: "Rubric score alignment",
        subtitle: "AI versus human scores for 324 decks on the common 1–7 scale.",
        dataset: "score_alignment",
        sourceId: "score_alignment_sql",
        defaultSort: { field: "dimension", direction: "asc" },
        density: "spacious",
        layout: "full",
        columns: [
          { field: "dimension", label: "Dimension", type: "text" },
          { field: "aiMean", label: "AI mean", type: "number", format: "number" },
          { field: "humanMean", label: "Human mean", type: "number", format: "number" },
          {
            field: "aiMinusHuman",
            label: "AI − human",
            type: "number",
            format: "number",
            movement: true,
          },
          {
            field: "meanAbsoluteDifference",
            label: "Mean absolute gap",
            type: "number",
            format: "number",
          },
          {
            field: "exactAgreement",
            label: "Exact agreement",
            type: "percent",
            format: "percent",
          },
          { field: "withinOne", label: "Within 1 point", type: "percent", format: "percent" },
          {
            field: "pearsonCorrelation",
            label: "Pearson r",
            type: "number",
            format: "number",
          },
        ],
      },
      {
        id: "latency_table",
        title: "Task latency by phase",
        subtitle: "Provider-reported task duration in seconds; wall time benefits from parallel execution.",
        dataset: "latency",
        sourceId: "latency_sql",
        defaultSort: { field: "taskType", direction: "asc" },
        density: "spacious",
        layout: "full",
        columns: [
          { field: "taskType", label: "Task type", type: "text" },
          { field: "tasks", label: "Tasks", type: "number", format: "number" },
          { field: "meanSeconds", label: "Mean, sec", type: "number", format: "number" },
          { field: "medianSeconds", label: "Median, sec", type: "number", format: "number" },
          { field: "p95Seconds", label: "P95, sec", type: "number", format: "number" },
          { field: "maximumSeconds", label: "Maximum, sec", type: "number", format: "number" },
        ],
      },
    ],
    sources,
    blocks: [
      { id: "title", type: "markdown", body: `# ${title}` },
      {
        id: "executive_summary",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## Executive Summary\n\n- **AI classified the later A8 deck substantially better than the human reviewer.** GPT-5.6 Terra was correct on **${classification.ai.correct}/${population.pairs} pairs (${percent(classification.ai.accuracy)})**, versus **${classification.human.correct}/${population.pairs} (${percent(classification.human.accuracy)})** for the human review—a paired advantage of **${points(classification.pairedComparison.accuracyDifference)}**. The paired difference was statistically credible (approximate 95% interval **${points(classification.pairedComparison.difference95[0])} to ${points(classification.pairedComparison.difference95[1])}**; exact McNemar p < 0.001).\n- **Confidence helped identify safer decisions.** Accuracy was **${percent(classification.confidenceCalibration[4].observedAccuracy)}** at confidence 5 (48/50), **${percent(classification.confidenceCalibration[3].observedAccuracy)}** at confidence 4 (56/72), and **${percent(classification.confidenceCalibration[2].observedAccuracy)}** at confidence 3 (22/39).\n- **Rubric scores were not interchangeable.** Across four dimensions, exact AI–human agreement was only **${percent(Math.min(...scoring.comparisonByDimension.map((row) => row.exactAgreementRate)))}–${percent(Math.max(...scoring.comparisonByDimension.map((row) => row.exactAgreementRate)))}** and Pearson correlations were **${number(Math.min(...scoring.comparisonByDimension.map((row) => row.pearsonCorrelation)), 2)}–${number(Math.max(...scoring.comparisonByDimension.map((row) => row.pearsonCorrelation)), 2)}**. Use the AI classification result, but do not treat its 1–7 scores as a direct substitute for one human rater's scores.\n- **The full workflow was operationally clean.** All **${population.tasks.toLocaleString()} tasks** completed on their first attempt with zero failures in **${number(execution.wallTimeMinutes)} minutes** at concurrency 20.`,
      },
      {
        id: "headline_metrics",
        type: "metric-strip",
        cardIds: ["ai_accuracy", "human_accuracy", "wall_time", "completion"],
      },
      {
        id: "accuracy_finding",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## AI was materially more accurate at identifying A8\n\nThe AI made **29 more correct decisions** on the same 162 pairs. Its 95% Wilson interval was **${percent(classification.ai.wilson95[0])}–${percent(classification.ai.wilson95[1])}**, compared with **${percent(classification.human.wilson95[0])}–${percent(classification.human.wilson95[1])}** for the human reviewer. This supports using the AI as a strong chronology classifier, while retaining adjudication because **${classification.ai.incorrect} pairs** were still wrong.`,
      },
      { id: "accuracy_visual", type: "chart", chartId: "accuracy_chart", layout: "full" },
      {
        id: "paired_finding",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## The advantage came from many AI-only wins\n\nBoth evaluators were correct on **${classification.pairedComparison.bothCorrect} pairs**. On disagreements in correctness, AI alone was correct on **${classification.pairedComparison.aiOnlyCorrect} pairs**, while the human alone was correct on **${classification.pairedComparison.humanOnlyCorrect}**. They selected the same A8 slot on **${classification.agreement.count}/${population.pairs} pairs (${percent(classification.agreement.rate)})**, but that agreement was only modest after accounting for their X/Y choice rates (Cohen's κ = ${number(classification.agreement.cohenKappa, 2)}).`,
      },
      {
        id: "paired_visual",
        type: "chart",
        chartId: "paired_outcomes_chart",
        layout: "full",
      },
      {
        id: "confidence_finding",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## Confidence separated strong from weak classifications\n\nObserved accuracy rose monotonically from confidence 3 through 5. Confidence 5 produced only **${classification.ai.confidenceFiveErrors} errors in 50 pairs**; confidence 3 was close to chance at **${percent(classification.confidenceCalibration[2].observedAccuracy)}**. Confidence 2 had only one observation and should not be interpreted as a stable rate. **Operational implication:** automate or lightly review confidence-5 decisions; route confidence 1–3 to a second reviewer or model, and choose the treatment of confidence 4 based on error tolerance.`,
      },
      {
        id: "confidence_visual",
        type: "chart",
        chartId: "confidence_chart",
        layout: "full",
      },
      {
        id: "score_finding",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## Rubric scoring remained a different judgment task\n\nThe AI was stricter on average for informational (**${number(scoring.comparisonByDimension[0].meanBiasAiMinusHuman)} points**), logical (**${number(scoring.comparisonByDimension[1].meanBiasAiMinusHuman)}**), and overall quality (**${number(scoring.comparisonByDimension[3].meanBiasAiMinusHuman)}**); presentation means were nearly identical. Yet deck-level correlations stayed weak, peaking at **${number(scoring.comparisonByDimension[2].pearsonCorrelation, 2)}** for presentation. Classification success therefore did not translate into score equivalence.`,
      },
      {
        id: "mean_scores_visual",
        type: "chart",
        chartId: "mean_scores_chart",
        layout: "full",
      },
      {
        id: "score_detail_text",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## Most score gaps were small, but exact agreement was uncommon\n\nDepending on dimension, **${percent(Math.min(...scoring.comparisonByDimension.map((row) => row.withinOneRate)))}–${percent(Math.max(...scoring.comparisonByDimension.map((row) => row.withinOneRate)))}** of deck scores were within one point, while only **${percent(Math.min(...scoring.comparisonByDimension.map((row) => row.exactAgreementRate)))}–${percent(Math.max(...scoring.comparisonByDimension.map((row) => row.exactAgreementRate)))}** matched exactly. The strongest practical use is comparative screening with evidence, not reproducing a single human's absolute score.`,
      },
      {
        id: "score_alignment_detail",
        type: "table",
        tableId: "score_alignment_table",
        layout: "full",
      },
      {
        id: "execution_finding",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## Concurrency 20 delivered the full study in under 38 minutes\n\nThe workflow processed **${number(execution.tasksPerMinute)} tasks per minute** with effective average concurrency **${number(execution.effectiveAverageConcurrency)}**. Median rubric latency was **${number(seconds(execution.latencyMs.rubric.p50))} seconds**; median classification latency was **${number(seconds(execution.latencyMs.classification.p50))} seconds** because classifiers received both PDFs. The long-deck tail reached **${number(seconds(execution.latencyMs.classification.maximum))} seconds**, but no task timed out or retried. Token telemetry recorded **${number(execution.tokens.input / 1_000_000)}M input tokens** (including **${number(execution.tokens.cachedInput / 1_000_000)}M cached input**) and **${number(execution.tokens.output / 1_000_000, 2)}M output tokens**; ChatGPT plan usage is not directly inferable from token counts.`,
      },
      { id: "latency_detail", type: "table", tableId: "latency_table", layout: "full" },
      {
        id: "scope",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## This run measured one model, one prompt, and one neutral reviewer\n\nThe blind profile used **${protocol.rubricDimensions} dimensions**: informational, logical, presentational, and holistic overall quality. It used **one neutral reviewer configuration**, not a panel of personas; **one locked prompt/protocol**; **GPT-5.6 Terra at medium reasoning**; and **one independent run per task**. Every rubric had its own fresh thread, and classifications ran later in separate threads with no score or truth access. The study therefore measures AI–human differences under one fixed configuration—it **does not decompose variance into model, prompt-engineering, persona, or run-to-run components**.`,
      },
      {
        id: "recommendations",
        type: "markdown",
        body: `## Recommended next steps\n\n1. **Use the AI classification as a first-pass A5/A8 detector.** Confidence-5 decisions are the strongest automation candidate; send lower-confidence cases to adjudication.\n2. **Keep rubric scores separate from human scores.** Report AI and human scores as different raters until a multi-rater calibration study shows interchangeability.\n3. **Run a repeated factorial variance study.** Cross at least two models, two prompt variants, and the intended persona set, with 3–5 independent repetitions per cell. Estimate variance components with pair/deck random effects.\n4. **Add a second human reviewer.** Inter-human reliability is needed to interpret whether low AI–human score correlation reflects AI error, human subjectivity, or both.`,
      },
      {
        id: "questions",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## Further questions\n\n- Does the ${percent(classification.ai.accuracy)} AI accuracy reproduce on a second independent run?\n- Which of the 36 AI errors are genuinely ambiguous versus systematic failure modes?\n- Do confidence-based adjudication rules preserve accuracy while reducing review time?\n- How much score variance comes from model choice, prompt wording, reviewer persona, and stochastic repetition?`,
      },
      {
        id: "caveats",
        type: "markdown",
        sourceId: "validated_metrics",
        body: `## Caveats and assumptions\n\n- The score comparison has **one human reviewer**, so human scores are a comparator, not objective ground truth.\n- The official A5/A8 key establishes chronology; it does not prove that every A8 deck is better on every rubric.\n- AI confidence is self-reported and not a calibrated probability. Confidence 2 has n=1 and confidence 1 has n=0.\n- **${population.decksWithoutMachineReadableText} of ${population.decks} decks** lacked usable machine-readable text; every page was still supplied as an ordered 1100-pixel rendering.\n- The paired accuracy interval is an approximate normal interval; the exact McNemar test supports the same directional conclusion.\n- Results apply to this fixed model, prompt, representation, and neutral-reviewer configuration.`,
      },
    ],
  },
  snapshot: {
    version: 1,
    generatedAt: metrics.generatedAt,
    status: "ready",
    datasets: {
      headline,
      accuracy,
      paired_outcomes: pairedOutcomes,
      confidence,
      mean_scores: meanScores,
      score_alignment: scoreAlignment,
      latency,
    },
  },
  sources,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      outputPath,
      blocks: artifact.manifest.blocks.length,
      charts: artifact.manifest.charts.length,
      tables: artifact.manifest.tables.length,
      datasets: Object.keys(artifact.snapshot.datasets),
    },
    null,
    2,
  ),
);
