import fs from "node:fs";
import path from "node:path";

const [baseArtifactPath, metricsPath, sequencePath, outputPath] = process.argv.slice(2);
if (!baseArtifactPath || !metricsPath || !sequencePath || !outputPath) {
  throw new Error(
    "Usage: node scripts/build-detailed-ai-human-report-artifact.mjs BASE_ARTIFACT_JSON VALIDATED_METRICS_JSON SCORE_SEQUENCE_JSON OUTPUT_ARTIFACT_JSON",
  );
}

const artifact = JSON.parse(fs.readFileSync(baseArtifactPath, "utf8"));
const metrics = JSON.parse(fs.readFileSync(metricsPath, "utf8"));
const sequence = JSON.parse(fs.readFileSync(sequencePath, "utf8"));
const { classification, execution, population, protocol, scoring } = metrics;
const percent = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;
const number = (value, digits = 1) => value.toFixed(digits);
const seconds = (value, digits = 0) => `${value.toFixed(digits)} sec`;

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

const humanConfidence5 = sequence.human.pairChoice.confidenceLevels.find(
  (row) => row.confidence === 5,
);
const aiConfidence5 = sequence.ai.pairChoice.confidenceLevels.find(
  (row) => row.confidence === 5,
);
const humanScore4 = sequence.human.scoreCounts.find((row) => row.score === 4);
const aiScore4 = sequence.ai.scoreCounts.find((row) => row.score === 4);

const detailedHeadline = [{
  aiAccuracy: classification.ai.accuracy,
  humanAccuracy: classification.human.accuracy,
  aiAdvantage: classification.pairedComparison.accuracyDifference,
  mcnemarP: classification.pairedComparison.exactMcNemarPValue,
  humanMedianCompletionSeconds: sequence.humanPace.medianSecondsBetweenCompletions,
  humanWithinTwoMinutesRate: sequence.humanPace.completedWithinTwoMinutesRate,
  humanWithinFiveMinutesRate: sequence.humanPace.completedWithinFiveMinutesRate,
  aiConfidenceFiveAccuracy: aiConfidence5.accuracy,
  humanConfidenceFiveAccuracy: humanConfidence5.accuracy,
  humanTraitsWithinOneRate: sequence.human.firstThreeTraits.withinOneRate,
  aiTraitsWithinOneRate: sequence.ai.firstThreeTraits.withinOneRate,
  humanAllEqualRate: sequence.human.firstThreeTraits.allEqualRate,
  aiAllEqualRate: sequence.ai.firstThreeTraits.allEqualRate,
  humanScore4Share: humanScore4.share,
  aiScore4Share: aiScore4.share,
  tasks: population.tasks,
  failures: execution.attempts.failedTasks,
}];

const confidenceBoth = [sequence.human, sequence.ai].flatMap((summary) =>
  summary.pairChoice.confidenceLevels.map((row) => ({
    evaluator: summary.label,
    confidence: String(row.confidence),
    confidenceLevel: row.confidence,
    observedAccuracy: row.accuracy,
    pairs: row.count,
    correct: row.correct,
    incorrect: row.count - row.correct,
  })),
);

const scoreProximity = [sequence.human, sequence.ai].flatMap((summary) => [
  {
    evaluator: summary.label,
    metric: "Adjacent scores equal",
    metricOrder: 1,
    rate: summary.traitTransitions.exactMatchRate,
    observations: summary.traitTransitions.count,
  },
  {
    evaluator: summary.label,
    metric: "Adjacent scores within 1",
    metricOrder: 2,
    rate: summary.traitTransitions.withinOneRate,
    observations: summary.traitTransitions.count,
  },
  {
    evaluator: summary.label,
    metric: "Three traits all equal",
    metricOrder: 3,
    rate: summary.firstThreeTraits.allEqualRate,
    observations: summary.deckCount,
  },
  {
    evaluator: summary.label,
    metric: "Three traits within 1",
    metricOrder: 4,
    rate: summary.firstThreeTraits.withinOneRate,
    observations: summary.deckCount,
  },
]);

const scoreDistribution = [sequence.human, sequence.ai].flatMap((summary) =>
  summary.scoreCounts.map((row) => ({
    evaluator: summary.label,
    score: String(row.score),
    scoreValue: row.score,
    count: row.count,
    share: row.share,
    totalScores: 1296,
  })),
);

const humanPace = sequence.humanPace.buckets.map((row, index) => ({
  paceBucket: row.bucket,
  paceOrder: index + 1,
  pairs: row.pairs,
  correct: row.correct,
  accuracy: row.accuracy,
}));

const slotAccuracy = classification.correctnessByTruthSlot.flatMap((row) => [
  {
    actualA8Slot: `A8 was deck ${row.actualA8Slot}`,
    evaluator: "AI",
    accuracy: row.aiAccuracy,
    correct: row.aiCorrect,
    pairs: row.pairs,
  },
  {
    actualA8Slot: `A8 was deck ${row.actualA8Slot}`,
    evaluator: "Human",
    accuracy: row.humanAccuracy,
    correct: row.humanCorrect,
    pairs: row.pairs,
  },
]);

const selectionLink = [sequence.human, sequence.ai].map((summary) => ({
  evaluator: summary.label,
  choseHigherScoredDeck: summary.pairChoice.selectedHigherRate,
  choseScoreTie: summary.pairChoice.selectedTieRate,
  choseLowerScoredDeck: summary.pairChoice.selectedLowerRate,
  meanScoreGapCorrect: summary.pairChoice.meanAbsoluteDeckGapWhenCorrect,
  meanScoreGapIncorrect: summary.pairChoice.meanAbsoluteDeckGapWhenIncorrect,
  errorsWithGapAtMostHalf: summary.pairChoice.incorrectWithGapAtMostHalfRate,
}));

artifact.snapshot.datasets.detailed_headline = detailedHeadline;
artifact.snapshot.datasets.confidence_both = confidenceBoth;
artifact.snapshot.datasets.score_proximity = scoreProximity;
artifact.snapshot.datasets.score_distribution = scoreDistribution;
artifact.snapshot.datasets.human_pace = humanPace;
artifact.snapshot.datasets.slot_accuracy = slotAccuracy;
artifact.snapshot.datasets.selection_link = selectionLink;
artifact.snapshot.generatedAt = new Date().toISOString();

const additionalSources = [
  {
    id: "score_sequence_analysis",
    label: "Human and AI score-sequence diagnostics",
    path: "score-sequence-analysis.json",
  },
  sqliteSource(
    "detailed_headline_sql",
    "Detailed headline comparison",
    "detailed_headline",
    "SELECT * FROM detailed_headline;",
    "Returns classification, pace, confidence, score-clustering, and execution headline metrics.",
    [
      "Accuracy = correct A8 classifications / 162 official pairs.",
      "Completion pace is the interval between consecutive human pair-completion timestamps, excluding gaps over 30 minutes and duplicate timestamps.",
      "Trait proximity uses informational, logical, and presentational scores; overall is excluded.",
    ],
  ),
  sqliteSource(
    "confidence_both_sql",
    "AI and human confidence calibration",
    "confidence_both",
    "SELECT evaluator, confidence, confidenceLevel, observedAccuracy, pairs, correct, incorrect FROM confidence_both ORDER BY confidenceLevel, evaluator;",
    "Returns observed accuracy and sample size at each populated confidence level for both evaluators.",
    ["Observed accuracy = correct classifications / pairs at the stated confidence level."],
  ),
  sqliteSource(
    "score_proximity_sql",
    "Within-deck score-proximity diagnostics",
    "score_proximity",
    "SELECT evaluator, metric, metricOrder, rate, observations FROM score_proximity ORDER BY metricOrder, evaluator;",
    "Returns descriptive indicators of similarity among the first three rubric scores.",
    [
      "Adjacent transitions are informational-to-logical and logical-to-presentational within a deck.",
      "Score proximity is descriptive and cannot by itself identify anchoring or halo causally.",
    ],
  ),
  sqliteSource(
    "score_distribution_sql",
    "Rubric score distributions",
    "score_distribution",
    "SELECT evaluator, score, scoreValue, count, share, totalScores FROM score_distribution ORDER BY scoreValue, evaluator;",
    "Returns all 1,296 rubric scores per evaluator across four dimensions and 324 decks.",
    ["Share = count at a score point / 1,296 rubric scores for the evaluator."],
  ),
  sqliteSource(
    "human_pace_sql",
    "Human pair-completion pace proxy",
    "human_pace",
    "SELECT paceBucket, paceOrder, pairs, correct, accuracy FROM human_pace ORDER BY paceOrder;",
    "Returns pair counts and accuracy by interval since the prior human pair completion.",
    [
      "Intervals over 30 minutes and duplicate timestamps are excluded as session breaks or non-informative events.",
      "Completion intervals are not direct measures of active reading time.",
    ],
  ),
  sqliteSource(
    "slot_accuracy_sql",
    "Accuracy by true A8 deck slot",
    "slot_accuracy",
    "SELECT actualA8Slot, evaluator, accuracy, correct, pairs FROM slot_accuracy ORDER BY actualA8Slot, evaluator;",
    "Returns accuracy separately for pairs where deck X or deck Y was the true A8 deck.",
    ["Accuracy = correct classifications / pairs at the stated true A8 slot."],
  ),
  sqliteSource(
    "selection_link_sql",
    "Relationship between scores and A8 selection",
    "selection_link",
    "SELECT evaluator, choseHigherScoredDeck, choseScoreTie, choseLowerScoredDeck, meanScoreGapCorrect, meanScoreGapIncorrect, errorsWithGapAtMostHalf FROM selection_link ORDER BY evaluator;",
    "Returns descriptive alignment between each evaluator's classification and its own mean four-dimension deck scores.",
    [
      "Chose higher-scored deck compares the selected A8 deck with the other deck's mean four-dimension score.",
      "AI classification was isolated from AI rubric scores, so its selection-score relationship is not a decision input relationship.",
    ],
  ),
  {
    id: "belle_2017",
    label: "Bellé, Cantarelli & Belardinelli (2017) — anchoring and halo in performance appraisal",
    href: "https://doi.org/10.1177/0734371X17704891",
  },
  {
    id: "pegors_2015",
    label: "Pegors et al. (2015) — sequential response and stimulus biases",
    href: "https://doi.org/10.1037/xge0000069",
  },
  {
    id: "zhao_2017",
    label: "Zhao et al. (2017) — sequential effects in essay ratings",
    href: "https://doi.org/10.3389/fpsyg.2017.00933",
  },
  {
    id: "gmac_2006",
    label: "GMAC/ACT (2006) — analytic rubric study",
    href: "https://www.gmac.com/market-intelligence-and-research/research-library/gmat-test-taker-data/research-reports-gmat-related/gmat-analytic-rubric-study-report",
  },
  {
    id: "weenig_2002",
    label: "Weenig & Maarleveld (2002) — time constraint and complex information search",
    href: "https://doi.org/10.1016/S0167-4870(02)00134-4",
  },
  {
    id: "maule_2000",
    label: "Maule, Hockey & Bdzola (2000) — time pressure and decision strategy",
    href: "https://doi.org/10.1016/S0001-6918(00)00033-0",
  },
];

const sourceById = new Map(
  [...artifact.manifest.sources, ...additionalSources].map((source) => [source.id, source]),
);
artifact.manifest.sources = Array.from(sourceById.values());
artifact.sources = artifact.manifest.sources;

artifact.manifest.title = "AI vs Human Pitch-Deck Evaluation";
artifact.manifest.description =
  "Detailed manager-facing comparison of AI and human pitch-deck evaluation, including classification accuracy, score behavior, review pace, sequential-bias research, and operating recommendations.";
artifact.manifest.generatedAt = new Date().toISOString();

artifact.manifest.cards = [
  {
    id: "ai_accuracy_detailed",
    description: "Correct identification of the true A8 deck across all 162 official pairs.",
    dataset: "detailed_headline",
    sourceId: "detailed_headline_sql",
    metrics: [
      { label: "AI accuracy", field: "aiAccuracy", format: "percent" },
      { label: "vs human", field: "aiAdvantage", format: "percent", signed: true },
    ],
  },
  {
    id: "human_accuracy_detailed",
    description: "Human classification accuracy on the same official pairs.",
    dataset: "detailed_headline",
    sourceId: "detailed_headline_sql",
    metrics: [{ label: "Human accuracy", field: "humanAccuracy", format: "percent" }],
  },
  {
    id: "human_pace_detailed",
    description: "Median interval between consecutive human pair-completion timestamps within active sessions.",
    dataset: "detailed_headline",
    sourceId: "detailed_headline_sql",
    metrics: [
      { label: "Median completion interval, sec", field: "humanMedianCompletionSeconds", format: "number" },
      { label: "Within 2 minutes", field: "humanWithinTwoMinutesRate", format: "percent" },
    ],
  },
  {
    id: "confidence_five_detailed",
    description: "Observed accuracy among predictions assigned the maximum confidence level.",
    dataset: "detailed_headline",
    sourceId: "detailed_headline_sql",
    metrics: [
      { label: "AI confidence-5 accuracy", field: "aiConfidenceFiveAccuracy", format: "percent" },
      { label: "Human confidence-5 accuracy", field: "humanConfidenceFiveAccuracy", format: "percent" },
    ],
  },
];

const baseCharts = new Map(artifact.manifest.charts.map((chart) => [chart.id, chart]));
const accuracyChart = baseCharts.get("accuracy_chart");
const pairedChart = baseCharts.get("paired_outcomes_chart");
const meanScoresChart = baseCharts.get("mean_scores_chart");

const confidenceChart = {
  id: "confidence_both_chart",
  title: "Observed accuracy by confidence level",
  subtitle: "Pair counts vary by level; AI did not use confidence 1 and used confidence 2 once.",
  type: "bar",
  dataset: "confidence_both",
  sourceId: "confidence_both_sql",
  intent: "comparison",
  question: "How well did confidence distinguish correct and incorrect classifications?",
  rationale: "Grouped ordered bars compare calibration for both evaluators on the common 1–5 scale.",
  comparisonContext: { denominator: "pairs at each populated confidence level", unit: "share correct" },
  encodings: {
    x: { field: "confidence", type: "ordinal", label: "Confidence level" },
    y: { field: "observedAccuracy", type: "quantitative", label: "Observed accuracy", format: "percent" },
    color: { field: "evaluator", type: "nominal", label: "Evaluator" },
    tooltip: [
      { field: "pairs", type: "quantitative", label: "Pairs" },
      { field: "correct", type: "quantitative", label: "Correct" },
      { field: "incorrect", type: "quantitative", label: "Incorrect" },
    ],
  },
  valueFormat: "percent",
  yAxisTitle: "Observed accuracy",
  layout: "full",
  palette: { kind: "categorical", name: "blue-orange" },
  labels: { values: "all" },
  settings: { groupMode: "grouped", showValues: true, sort: "none" },
};

const slotAccuracyChart = {
  id: "slot_accuracy_chart",
  title: "Accuracy by the true A8 deck slot",
  subtitle: "85 pairs had A8 in slot X and 77 pairs had A8 in slot Y.",
  type: "bar",
  dataset: "slot_accuracy",
  sourceId: "slot_accuracy_sql",
  intent: "comparison",
  question: "Did performance change depending on whether X or Y was the true A8 deck?",
  rationale: "Grouped bars expose a possible slot asymmetry without averaging it away.",
  comparisonContext: { denominator: "pairs at each true A8 slot", unit: "share correct" },
  encodings: {
    x: { field: "actualA8Slot", type: "nominal", label: "True A8 slot" },
    y: { field: "accuracy", type: "quantitative", label: "Accuracy", format: "percent" },
    color: { field: "evaluator", type: "nominal", label: "Evaluator" },
    tooltip: [
      { field: "correct", type: "quantitative", label: "Correct" },
      { field: "pairs", type: "quantitative", label: "Pairs" },
    ],
  },
  valueFormat: "percent",
  yAxisTitle: "Accuracy",
  layout: "full",
  palette: { kind: "categorical", name: "blue-orange" },
  labels: { values: "all" },
  settings: { groupMode: "grouped", showValues: true, sort: "none" },
};

const humanPaceChart = {
  id: "human_pace_chart",
  title: "Human pair completions by pace interval",
  subtitle: "156 within-session intervals; five session-break or duplicate intervals excluded.",
  type: "horizontalBar",
  dataset: "human_pace",
  sourceId: "human_pace_sql",
  intent: "distribution",
  question: "How quickly were consecutive human pair reviews completed?",
  rationale: "Horizontal bars keep the long pace-bucket labels readable and show the concentration directly.",
  comparisonContext: { denominator: "156 active within-session completion intervals", unit: "pairs" },
  encodings: {
    x: { field: "paceBucket", type: "ordinal", label: "Interval since prior completion" },
    y: { field: "pairs", type: "quantitative", label: "Pairs", format: "number" },
    tooltip: [
      { field: "correct", type: "quantitative", label: "Correct" },
      { field: "accuracy", type: "quantitative", label: "Accuracy", format: "percent" },
    ],
  },
  valueFormat: "number",
  yAxisTitle: "Pairs",
  layout: "full",
  palette: { kind: "sequential", name: "orange" },
  labels: { values: "all" },
  settings: { showValues: true, sort: "none" },
};

const scoreProximityChart = {
  id: "score_proximity_chart",
  title: "Similarity among the first three rubric scores",
  subtitle: "Informational, logical, and presentational scores across 324 decks per evaluator.",
  type: "bar",
  dataset: "score_proximity",
  sourceId: "score_proximity_sql",
  intent: "comparison",
  question: "Were the human review's neighboring rubric scores unusually close?",
  rationale: "Grouped percentage bars compare several complementary proximity indicators.",
  comparisonContext: { denominator: "324 decks or 648 adjacent transitions", unit: "share" },
  encodings: {
    x: { field: "metric", type: "ordinal", label: "Proximity indicator" },
    y: { field: "rate", type: "quantitative", label: "Share", format: "percent" },
    color: { field: "evaluator", type: "nominal", label: "Evaluator" },
    tooltip: [{ field: "observations", type: "quantitative", label: "Observations" }],
  },
  valueFormat: "percent",
  yAxisTitle: "Share",
  layout: "full",
  palette: { kind: "categorical", name: "blue-orange" },
  labels: { values: "all" },
  settings: { groupMode: "grouped", showValues: true, sort: "none" },
};

const scoreDistributionChart = {
  id: "score_distribution_chart",
  title: "Distribution of all rubric scores",
  subtitle: "1,296 scores per evaluator across four dimensions and 324 decks.",
  type: "bar",
  dataset: "score_distribution",
  sourceId: "score_distribution_sql",
  intent: "distribution",
  question: "How fully did each evaluator use the 1–7 score scale?",
  rationale: "Grouped bars reveal range restriction and central tendency on the common scale.",
  comparisonContext: { denominator: "1,296 scores per evaluator", unit: "share of scores" },
  encodings: {
    x: { field: "score", type: "ordinal", label: "Rubric score" },
    y: { field: "share", type: "quantitative", label: "Share of scores", format: "percent" },
    color: { field: "evaluator", type: "nominal", label: "Evaluator" },
    tooltip: [
      { field: "count", type: "quantitative", label: "Scores" },
      { field: "totalScores", type: "quantitative", label: "Total" },
    ],
  },
  valueFormat: "percent",
  yAxisTitle: "Share of scores",
  layout: "full",
  palette: { kind: "categorical", name: "blue-orange" },
  labels: { values: "all" },
  settings: { groupMode: "grouped", showValues: true, sort: "none" },
};

artifact.manifest.charts = [
  accuracyChart,
  pairedChart,
  slotAccuracyChart,
  humanPaceChart,
  confidenceChart,
  scoreProximityChart,
  scoreDistributionChart,
  meanScoresChart,
];

const baseTables = new Map(artifact.manifest.tables.map((table) => [table.id, table]));
const selectionLinkTable = {
  id: "selection_link_table",
  title: "Relationship between classification and rubric scores",
  subtitle: "Descriptive alignment with each evaluator's own mean four-dimension deck scores.",
  dataset: "selection_link",
  sourceId: "selection_link_sql",
  defaultSort: { field: "evaluator", direction: "asc" },
  density: "compact",
  layout: "full",
  columns: [
    { field: "evaluator", label: "Evaluator", type: "text" },
    { field: "choseHigherScoredDeck", label: "Higher score", type: "percent", format: "percent" },
    { field: "choseScoreTie", label: "Score tie", type: "percent", format: "percent" },
    { field: "choseLowerScoredDeck", label: "Lower score", type: "percent", format: "percent" },
  ],
};
const baseScoreAlignmentTable = baseTables.get("score_alignment_table");
const scoreAlignmentTable = {
  ...baseScoreAlignmentTable,
  density: "compact",
  columns: baseScoreAlignmentTable.columns.filter((column) =>
    [
      "dimension",
      "aiMean",
      "humanMean",
      "meanAbsoluteDifference",
      "exactAgreement",
      "pearsonCorrelation",
    ].includes(column.field),
  ),
};
artifact.manifest.tables = [
  selectionLinkTable,
  scoreAlignmentTable,
  baseTables.get("latency_table"),
];

const title = artifact.manifest.title;
artifact.manifest.blocks = [
  { id: "title", type: "markdown", body: `# ${title}` },
  {
    id: "executive_summary",
    type: "markdown",
    sourceId: "detailed_headline_sql",
    body: `## Executive Summary\n\n- **AI was substantially more accurate on the A5/A8 prediction task.** It correctly identified the later deck on **126/162 pairs (${percent(classification.ai.accuracy)})**, versus **97/162 (${percent(classification.human.accuracy)})** for the human review: a paired advantage of **${percent(classification.pairedComparison.accuracyDifference)} points** and 29 additional correct decisions (exact McNemar p < 0.001).\n\n- **Fast human review is a credible explanation for some missed evidence, but it is not proven as the cause.** The median interval between consecutive human pair completions was **${seconds(sequence.humanPace.medianSecondsBetweenCompletions)}**, and **${percent(sequence.humanPace.completedWithinTwoMinutesRate)}** were completed within two minutes. These timestamps are a pace proxy, not direct reading-time telemetry.\n\n- **Prior-score influence is scientifically plausible, yet this dataset does not show greater human score clustering.** Human scores for the first three traits stayed within one point on **${percent(sequence.human.firstThreeTraits.withinOneRate)}** of decks; independently generated AI scores did so on **${percent(sequence.ai.firstThreeTraits.withinOneRate)}**. The human sequence therefore cannot be diagnosed as anchoring from score proximity alone.\n\n- **Use AI for chronology classification, not as an unquestioned replacement for human rubric scoring.** AI rubric scores were heavily centered on 4 and had weak deck-level agreement with the human scores, even though the isolated AI classifier was more accurate.`,
  },
  {
    id: "headline_metrics",
    type: "metric-strip",
    cardIds: [
      "ai_accuracy_detailed",
      "human_accuracy_detailed",
      "human_pace_detailed",
    ],
  },
  {
    id: "study_definition",
    type: "markdown",
    sourceId: "validated_metrics",
    body: `## What was compared\n\nThe study covered **${population.pairs} blind pairs and ${population.decks} decks**. Both evaluators scored four 1–7 dimensions—**informational, logical, presentational, and overall**—and selected which deck was the later A8 submission. The AI used GPT-5.6 Terra at medium reasoning. Each of its ${population.rubricTasks.toLocaleString()} rubric tasks ran independently; the ${population.classificationTasks} A5/A8 decisions ran in separate threads with **no access to rubric scores or ground truth**. All ${population.totalUniqueRenderedPages.toLocaleString()} pages were supplied as ordered renderings, with extracted text when available.`,
  },
  {
    id: "accuracy_finding",
    type: "markdown",
    sourceId: "validated_metrics",
    body: `## AI produced 29 more correct A8 decisions\n\nAI accuracy was **${percent(classification.ai.accuracy)}**, compared with **${percent(classification.human.accuracy)}** for the human reviewer. The paired advantage was statistically strong and was not created by comparing different decks: both evaluators judged the same 162 pairs. The practical conclusion is narrower than “AI is better at evaluation”: it is better in this run at the **binary chronology prediction**.`,
  },
  { id: "accuracy_visual", type: "chart", chartId: "accuracy_chart", layout: "full" },
  {
    id: "paired_finding",
    type: "markdown",
    sourceId: "validated_metrics",
    body: `## Most of the performance gap came from AI-only wins\n\nBoth evaluators were correct on **${classification.pairedComparison.bothCorrect} pairs**. AI alone was correct on **${classification.pairedComparison.aiOnlyCorrect}**, while the human alone was correct on **${classification.pairedComparison.humanOnlyCorrect}**; both missed ${classification.pairedComparison.bothIncorrect}. This 41-to-12 imbalance shows that AI added information beyond the human review rather than merely echoing it.`,
  },
  { id: "paired_visual", type: "chart", chartId: "paired_outcomes_chart", layout: "full" },
  {
    id: "slot_finding",
    type: "markdown",
    sourceId: "validated_metrics",
    body: `## The human review showed a slot asymmetry\n\nWhen **X was the true A8 deck**, AI was correct on **${classification.correctnessByTruthSlot[0].aiCorrect}/${classification.correctnessByTruthSlot[0].pairs}, or ${percent(classification.correctnessByTruthSlot[0].aiAccuracy)}**; the human was correct on **${classification.correctnessByTruthSlot[0].humanCorrect}/${classification.correctnessByTruthSlot[0].pairs}, or ${percent(classification.correctnessByTruthSlot[0].humanAccuracy)}**. When Y was A8, the gap narrowed to ${percent(classification.correctnessByTruthSlot[1].aiAccuracy)} versus ${percent(classification.correctnessByTruthSlot[1].humanAccuracy)}. This suggests a possible comparison-order or slot-preference effect worth randomizing in the next study.`,
  },
  { id: "slot_visual", type: "chart", chartId: "slot_accuracy_chart", layout: "full" },
  {
    id: "why_ai_won",
    type: "markdown",
    body: `## Why AI likely performed better\n\n**Three mechanisms are supported by the workflow and observed data.** First, the final AI prediction was isolated from all earlier rubric scores, so a 4 or 5 could not mechanically anchor the A5/A8 choice. Second, the AI received every page in presentation order and generated explicit evidence for both decks before choosing; this favors systematic retrieval when slides contain direct wave, cohort, milestone, traction, funding, or timeline signals. Third, AI confidence was meaningfully calibrated: confidence 5 was correct on **48/50 pairs (${percent(aiConfidence5.accuracy)})**.\n\n**A fourth mechanism—human speed—is plausible but observational.** The reviewer reports that some decks were read very quickly and that explicit numbers could be missed. The completion timestamps support unusually rapid throughput, but this study did not record active reading time, page views, interruptions, or attention. The accuracy difference therefore establishes the outcome, not a single cause.`,
  },
  {
    id: "pace_finding",
    type: "markdown",
    sourceId: "score_sequence_analysis",
    body: `## Most human pair completions were very close together\n\nAmong **${sequence.humanPace.activeIntervals} within-session intervals**, the median time between pair completions was **${seconds(sequence.humanPace.medianSecondsBetweenCompletions)}**; **${percent(sequence.humanPace.completedWithinTwoMinutesRate)}** were at most two minutes and **${percent(sequence.humanPace.completedWithinFiveMinutesRate)}** were at most five minutes. Accuracy was ${percent(sequence.humanPace.buckets[0].accuracy)} in the ≤2-minute group and ${percent(sequence.humanPace.buckets[1].accuracy)} in the 2–5-minute group, but the slower group contained only ${sequence.humanPace.buckets[1].pairs} observations. The timestamps show pace, not causal speed effects.`,
  },
  { id: "pace_visual", type: "chart", chartId: "human_pace_chart", layout: "full" },
  {
    id: "time_pressure_research",
    type: "markdown",
    body: `## Research supports a speed–coverage trade-off in complex review\n\nA complex-choice experiment by [Weenig and Maarleveld (2002)](https://doi.org/10.1016/S0167-4870%2802%2900134-4) found that time constraints led people to screen on fewer attributes and retain fewer alternatives, with moderately important information especially likely to be dropped. [Maule, Hockey, and Bdzola (2000)](https://doi.org/10.1016/S0001-6918%2800%2900033-0) likewise showed that deadlines changed information-processing strategies, anxiety, and choices, while emphasizing that effects depend on task structure.\n\n**Relevance here:** rapid deck review can plausibly miss a small chronology marker or underweight one content dimension. **Limit:** these studies did not evaluate pitch decks, and the current review did not experimentally assign time pressure.`,
  },
  {
    id: "confidence_finding",
    type: "markdown",
    sourceId: "score_sequence_analysis",
    body: `## AI confidence was more decision-useful\n\nAI accuracy increased from **${percent(sequence.ai.pairChoice.confidenceLevels.find((row) => row.confidence === 3).accuracy)} at confidence 3** to **${percent(sequence.ai.pairChoice.confidenceLevels.find((row) => row.confidence === 4).accuracy)} at confidence 4** and **${percent(aiConfidence5.accuracy)} at confidence 5**. Human accuracy was not monotonic across levels 1–4 and reached ${percent(humanConfidence5.accuracy)} at confidence 5. Confidence is still self-reported and must be calibrated on future samples, but AI confidence already provides a useful triage signal.`,
  },
  { id: "confidence_visual", type: "chart", chartId: "confidence_both_chart", layout: "full" },
  {
    id: "sequential_research",
    type: "markdown",
    body: `## Prior-score influence is real in research, but not inevitable\n\n- [Bellé, Cantarelli, and Belardinelli (2017)](https://doi.org/10.1177/0734371X17704891) ran two field experiments with 600 public-sector managers and employees. High versus low anchors shifted ratings, and stronger performance on one dimension raised ratings on another—direct evidence of anchoring and halo in multi-dimensional appraisal.\n- [Pegors et al. (2015)](https://doi.org/10.1037/xge0000069) separated the prior stimulus from the prior numeric response across three experiments. Current ratings assimilated slightly toward the previous response, even across different judgment types.\n- [Zhao et al. (2017)](https://doi.org/10.3389/fpsyg.2017.00933) analyzed operational essay scoring by 88 raters and found assimilation toward recent scores; more experienced raters were less susceptible.\n- The [GMAC/ACT Analytic Rubric Study (2006)](https://www.gmac.com/market-intelligence-and-research/research-library/gmat-test-taker-data/research-reports-gmat-related/gmat-analytic-rubric-study-report) found no statistically significant difference between assigning four trained-rater domain scores after one reading and scoring each domain in separate readings on its 150-essay Stage 1 sample.\n\n**Conclusion:** showing or remembering a previous score can affect a later rating, but the size and even direction depend on task, training, and design. It should be treated as a testable risk—not assumed from neighboring scores alone.`,
  },
  {
    id: "local_sequence_finding",
    type: "markdown",
    sourceId: "score_sequence_analysis",
    body: `## This run does not show extra human score clustering\n\nFor the first three rubric dimensions, adjacent human scores matched exactly **${percent(sequence.human.traitTransitions.exactMatchRate)}** of the time and were within one point **${percent(sequence.human.traitTransitions.withinOneRate)}** of the time. The corresponding AI rates were higher: **${percent(sequence.ai.traitTransitions.exactMatchRate)}** exact and **${percent(sequence.ai.traitTransitions.withinOneRate)}** within one. Across whole decks, all three human trait scores were identical on ${percent(sequence.human.firstThreeTraits.allEqualRate)} of decks, versus ${percent(sequence.ai.firstThreeTraits.allEqualRate)} for AI.\n\nBecause every AI dimension was generated in an independent task, AI's stronger clustering cannot be caused by seeing its previous score. The observed similarity is therefore compatible with shared perceptions of overall deck quality, rubric overlap, or score-range restriction. Human adjacent-score correlation was higher (${number(sequence.human.traitTransitions.previousNextCorrelation, 2)} versus ${number(sequence.ai.traitTransitions.previousNextCorrelation, 2)}), but correlation alone cannot separate genuine cross-dimension quality from carryover.`,
  },
  { id: "score_proximity_visual", type: "chart", chartId: "score_proximity_chart", layout: "full" },
  {
    id: "range_finding",
    type: "markdown",
    sourceId: "score_sequence_analysis",
    body: `## AI scores were much more compressed around 4\n\nAI assigned score 4 to **${aiScore4.count}/${1296} rubric judgments (${percent(aiScore4.share)})**, compared with **${humanScore4.count}/${1296} (${percent(humanScore4.share)})** for the human. AI used scores 1–6 and never assigned 7; the human used the full 1–7 range. The AI score standard deviation was ${number(sequence.ai.scoreStandardDeviation, 2)}, roughly half the human value of ${number(sequence.human.scoreStandardDeviation, 2)}.\n\nThis is a **central-tendency or range-restriction concern**. Better A5/A8 classification does not mean the AI's absolute 1–7 rubric scores are more valid or more discriminating.`,
  },
  { id: "score_distribution_visual", type: "chart", chartId: "score_distribution_chart", layout: "full" },
  {
    id: "score_selection_finding",
    type: "markdown",
    sourceId: "score_sequence_analysis",
    body: `## Human comparison choices tracked the human rubric scores more closely\n\nThe human selected the deck with the higher mean rubric score on **${percent(sequence.human.pairChoice.selectedHigherRate)}** of pairs, versus **${percent(sequence.ai.pairChoice.selectedHigherRate)}** for AI. For AI, this gap is expected because classification was deliberately isolated from rubric scores. For the human, the relationship could be valid holistic consistency or score anchoring; the current design cannot distinguish those explanations.`,
  },
  { id: "selection_link_visual", type: "table", tableId: "selection_link_table", layout: "full" },
  {
    id: "rubric_alignment_finding",
    type: "markdown",
    sourceId: "validated_metrics",
    body: `## AI and human rubric scores are not interchangeable\n\nAcross informational, logical, presentational, and overall dimensions, exact agreement was only **${percent(Math.min(...scoring.comparisonByDimension.map((row) => row.exactAgreementRate)))}–${percent(Math.max(...scoring.comparisonByDimension.map((row) => row.exactAgreementRate)))}**. Pearson correlations ranged from ${number(Math.min(...scoring.comparisonByDimension.map((row) => row.pearsonCorrelation)), 2)} to ${number(Math.max(...scoring.comparisonByDimension.map((row) => row.pearsonCorrelation)), 2)}. Presentation means were nearly identical, but the AI averaged lower on informational, logical, and overall scores. Classification and rubric scoring should therefore be governed as separate outputs.`,
  },
  { id: "mean_scores_visual", type: "chart", chartId: "mean_scores_chart", layout: "full" },
  { id: "score_alignment_visual", type: "table", tableId: "score_alignment_table", layout: "full" },
  {
    id: "execution_finding",
    type: "markdown",
    sourceId: "validated_metrics",
    body: `## The AI workflow was operationally consistent\n\nAll **${population.tasks.toLocaleString()} tasks** completed on the first attempt with zero failures in **${number(execution.wallTimeMinutes)} minutes** at concurrency 20. The classifier phase was slower than a rubric task because each classifier compared two complete decks, but parallel execution kept the full study under 40 minutes.`,
  },
  { id: "latency_visual", type: "table", tableId: "latency_table", layout: "full" },
  {
    id: "recommendations",
    type: "markdown",
    body: `## Recommended next steps\n\n- **Keep the A5/A8 classifier isolated.** Do not expose it to rubric scores, previous pair decisions, or ground truth. Preserve one independent thread per decision.\n\n- **Use confidence-based review.** Accept or lightly review confidence-5 AI decisions; route confidence 1–3 to mandatory adjudication and evaluate the preferred threshold for confidence 4.\n\n- **Reduce human sequential influence by design.** Hide earlier numeric scores while the next rubric is being judged, require page-level evidence before revealing the scale, randomize rubric order across reviewers, and include short breaks.\n\n- **Capture actual review behavior.** Record rubric-level start/end times, pages opened, time per page, score edits, and order. Completion timestamps alone are insufficient.\n\n- **Add a second human reviewer.** This is necessary to estimate human inter-rater reliability and distinguish one reviewer's habits from systematic human behavior.\n\n- **Address AI score compression.** Add rubric-specific anchor examples across the full 1–7 range, audit score distributions by dimension, and test whether independent model repetitions improve discrimination without reducing classification accuracy.\n\n- **Run a crossed variance study.** Use at least two models, two prompt variants, the intended persona conditions, and 3–5 repetitions per cell so model, prompt, persona, stochastic, deck, and rater variance can be separated.`,
  },
  {
    id: "further_questions",
    type: "markdown",
    body: `## Further questions\n\n- Do pairs with explicit cohort, wave, date, or milestone labels account for most of the AI-only wins? Code these markers and compare accuracy by evidence type.\n\n- Does hiding previous human scores reduce adjacent-score dependence without lowering legitimate cross-dimension consistency?\n\n- Would a minimum evidence requirement improve human accuracy more than a minimum time requirement?\n\n- Can AI score-range compression be corrected without making scores noisier or reducing the 77.8% classification result?\n\n- How much of the remaining disagreement is true ambiguity rather than reviewer error?`,
  },
  {
    id: "caveats",
    type: "markdown",
    body: `## Caveats and assumptions\n\n- The study compares one AI configuration with one human reviewer. It does not estimate population-wide “AI versus human” performance.\n- Human completion intervals are a pace proxy, not active reading time; the first pair in each session and gaps over 30 minutes are excluded.\n- Score proximity, correlation, and selection-score consistency are descriptive. They cannot identify anchoring, halo, fatigue, or causality without randomized exposure or repeated reviewers.\n- The official A5/A8 key is objective for classification, but the four 1–7 rubric scores have no single objective ground truth. Agreement is not the same as accuracy.\n- AI confidence is self-reported and calibrated on only 162 pairs.\n- Eight decks lacked machine-readable text; all pages were still supplied as rendered images.`,
  },
];

artifact.package_info = null;
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
console.log(JSON.stringify({
  outputPath,
  title: artifact.manifest.title,
  blocks: artifact.manifest.blocks.length,
  cards: artifact.manifest.cards.length,
  charts: artifact.manifest.charts.length,
  tables: artifact.manifest.tables.length,
  sources: artifact.manifest.sources.length,
  datasets: Object.keys(artifact.snapshot.datasets).length,
}, null, 2));
