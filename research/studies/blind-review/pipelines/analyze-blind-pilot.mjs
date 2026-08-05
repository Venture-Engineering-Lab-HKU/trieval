import fs from "node:fs";
import path from "node:path";

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  const [headers, ...values] = rows;
  return values.map((cells) =>
    Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""])),
  );
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function percentile(values, proportion) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * proportion) - 1);
  return sorted[index];
}

function correlation(left, right) {
  if (left.length !== right.length || left.length < 2) return null;
  const leftMean = mean(left);
  const rightMean = mean(right);
  const numerator = left.reduce(
    (sum, value, index) => sum + (value - leftMean) * (right[index] - rightMean),
    0,
  );
  const leftSpread = Math.sqrt(left.reduce((sum, value) => sum + (value - leftMean) ** 2, 0));
  const rightSpread = Math.sqrt(
    right.reduce((sum, value) => sum + (value - rightMean) ** 2, 0),
  );
  return leftSpread && rightSpread ? numerator / (leftSpread * rightSpread) : null;
}

const [aiJsonPath, humanCsvPath, truthCsvPath, outputPath] = process.argv.slice(2);
if (!aiJsonPath || !humanCsvPath || !truthCsvPath || !outputPath) {
  throw new Error(
    "Usage: node scripts/analyze-blind-pilot.mjs AI_JSON HUMAN_CSV TRUTH_CSV OUTPUT_JSON",
  );
}

const ai = JSON.parse(fs.readFileSync(aiJsonPath, "utf8"));
const humanRows = parseCsv(fs.readFileSync(humanCsvPath, "utf8"));
const truthRows = parseCsv(fs.readFileSync(truthCsvPath, "utf8"));
const dimensions = ["informational", "logical", "presentational", "overall"];
const classifications = ai.tasks.filter((task) => task.taskKind === "classification");
const pairIds = classifications.map((task) => task.pairId).sort();
const pairSet = new Set(pairIds);
const relevantHumanRows = humanRows.filter((row) => pairSet.has(row.pair_id));
const relevantTruthRows = truthRows.filter((row) => pairSet.has(row.pair_id));

const truthByPair = new Map(
  relevantTruthRows.map((row) => [
    row.pair_id,
    row.deck_x_actual_wave === "A8" ? "X" : "Y",
  ]),
);
const humanByPair = new Map();
const humanDeckByKey = new Map();
for (const row of relevantHumanRows) {
  humanByPair.set(row.pair_id, row.guessed_a8_deck_slot);
  humanDeckByKey.set(`${row.pair_id}:${row.deck_slot}`, row);
}

const aiDeckScores = new Map();
for (const task of ai.tasks.filter((task) => task.taskKind === "rubric")) {
  const key = `${task.pairId}:${task.blindSlot}`;
  const scores = aiDeckScores.get(key) ?? {};
  for (const result of task.result?.dimension_results ?? []) {
    scores[result.dimension_id] = result.score;
  }
  aiDeckScores.set(key, scores);
}

const pairResults = classifications.map((task) => {
  const truth = truthByPair.get(task.pairId);
  const aiGuess = task.result?.guessed_a8_deck_slot;
  const humanGuess = humanByPair.get(task.pairId);
  return {
    pairId: task.pairId,
    truth,
    aiGuess,
    aiCorrect: aiGuess === truth,
    aiConfidence: task.result?.confidence_1to5,
    humanGuess,
    humanCorrect: humanGuess === truth,
    aiHumanAgree: aiGuess === humanGuess,
  };
});

const scoreMetrics = {};
for (const dimension of dimensions) {
  const aiScores = [];
  const humanScores = [];
  const a8Deltas = [];
  for (const pairId of pairIds) {
    const truthSlot = truthByPair.get(pairId);
    const a5Slot = truthSlot === "X" ? "Y" : "X";
    const aiA8 = aiDeckScores.get(`${pairId}:${truthSlot}`)?.[dimension];
    const aiA5 = aiDeckScores.get(`${pairId}:${a5Slot}`)?.[dimension];
    if (Number.isFinite(aiA8) && Number.isFinite(aiA5)) a8Deltas.push(aiA8 - aiA5);
    for (const slot of ["X", "Y"]) {
      const aiScore = aiDeckScores.get(`${pairId}:${slot}`)?.[dimension];
      const humanScore = Number(humanDeckByKey.get(`${pairId}:${slot}`)?.[`${dimension}_1to7`]);
      if (Number.isFinite(aiScore) && Number.isFinite(humanScore)) {
        aiScores.push(aiScore);
        humanScores.push(humanScore);
      }
    }
  }
  const absoluteErrors = aiScores.map((score, index) => Math.abs(score - humanScores[index]));
  scoreMetrics[dimension] = {
    deckComparisons: aiScores.length,
    aiMean: mean(aiScores),
    humanMean: mean(humanScores),
    meanAbsoluteDifference: mean(absoluteErrors),
    exactAgreementRate: mean(absoluteErrors.map((value) => Number(value === 0))),
    withinOneRate: mean(absoluteErrors.map((value) => Number(value <= 1))),
    pearsonCorrelation: correlation(aiScores, humanScores),
    meanActualA8MinusA5: mean(a8Deltas),
  };
}

const allDurations = ai.tasks.map((task) => task.engineMetadata?.durationMs).filter(Number.isFinite);
const rubricDurations = ai.tasks
  .filter((task) => task.taskKind === "rubric")
  .map((task) => task.engineMetadata?.durationMs)
  .filter(Number.isFinite);
const classificationDurations = ai.tasks
  .filter((task) => task.taskKind === "classification")
  .map((task) => task.engineMetadata?.durationMs)
  .filter(Number.isFinite);
const tokenTotal = (field) =>
  ai.tasks.reduce(
    (sum, task) => sum + (task.engineMetadata?.tokenUsage?.total?.[field] ?? 0),
    0,
  );
const wallTimeMs = new Date(ai.completedAt).getTime() - new Date(ai.createdAt).getTime();

const output = {
  generatedAt: new Date().toISOString(),
  sources: {
    aiJson: path.resolve(aiJsonPath),
    humanCsv: path.resolve(humanCsvPath),
    truthCsv: path.resolve(truthCsvPath),
  },
  population: {
    pairs: pairIds.length,
    decks: pairIds.length * 2,
    tasks: ai.tasks.length,
    rubricTasks: rubricDurations.length,
    classificationTasks: classificationDurations.length,
  },
  execution: {
    wallTimeMs,
    wallTimeMinutes: wallTimeMs / 60_000,
    tasksPerMinute: ai.tasks.length / (wallTimeMs / 60_000),
    providerDurationMs: allDurations.reduce((sum, value) => sum + value, 0),
    effectiveAverageConcurrency:
      allDurations.reduce((sum, value) => sum + value, 0) / wallTimeMs,
    attempts: {
      maximum: Math.max(...ai.tasks.map((task) => task.attemptCount)),
      retriedTasks: ai.tasks.filter((task) => task.attemptCount > 1).length,
      failedTasks: ai.failedTasks,
    },
    latencyMs: {
      all: {
        mean: mean(allDurations),
        p50: percentile(allDurations, 0.5),
        p95: percentile(allDurations, 0.95),
        maximum: Math.max(...allDurations),
      },
      rubric: {
        mean: mean(rubricDurations),
        p50: percentile(rubricDurations, 0.5),
        p95: percentile(rubricDurations, 0.95),
        maximum: Math.max(...rubricDurations),
      },
      classification: {
        mean: mean(classificationDurations),
        p50: percentile(classificationDurations, 0.5),
        p95: percentile(classificationDurations, 0.95),
        maximum: Math.max(...classificationDurations),
      },
    },
    tokens: {
      input: tokenTotal("inputTokens"),
      cachedInput: tokenTotal("cachedInputTokens"),
      output: tokenTotal("outputTokens"),
      total: tokenTotal("totalTokens"),
      projectedFullRunInputAtSameMix: tokenTotal("inputTokens") * (162 / pairIds.length),
    },
  },
  classification: {
    aiCorrect: pairResults.filter((row) => row.aiCorrect).length,
    aiAccuracy: mean(pairResults.map((row) => Number(row.aiCorrect))),
    humanCorrect: pairResults.filter((row) => row.humanCorrect).length,
    humanAccuracy: mean(pairResults.map((row) => Number(row.humanCorrect))),
    aiHumanAgreement: mean(pairResults.map((row) => Number(row.aiHumanAgree))),
    meanAiConfidence: mean(pairResults.map((row) => row.aiConfidence)),
    meanConfidenceWhenCorrect: mean(
      pairResults.filter((row) => row.aiCorrect).map((row) => row.aiConfidence),
    ),
    meanConfidenceWhenIncorrect: mean(
      pairResults.filter((row) => !row.aiCorrect).map((row) => row.aiConfidence),
    ),
    pairs: pairResults,
  },
  scoreComparison: scoreMetrics,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify(output, null, 2));
