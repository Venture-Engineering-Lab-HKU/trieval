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

function csvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(filePath, rows, headers) {
  const body = [headers, ...rows.map((row) => headers.map((header) => row[header]))]
    .map((row) => row.map(csvCell).join(","))
    .join("\n");
  fs.writeFileSync(filePath, `${body}\n`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sampleStandardDeviation(values) {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(
    values.reduce((sum, value) => sum + (value - average) ** 2, 0) /
      (values.length - 1),
  );
}

function percentile(values, proportion) {
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * proportion) - 1);
  return sorted[index];
}

function correlation(left, right) {
  assert(left.length === right.length && left.length > 1, "correlation inputs must align");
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
  return leftSpread && rightSpread ? numerator / (leftSpread * rightSpread) : 0;
}

function averageRanks(values) {
  const indexed = values.map((value, index) => ({ value, index }));
  indexed.sort((left, right) => left.value - right.value);
  const ranks = Array(values.length);
  for (let start = 0; start < indexed.length; ) {
    let end = start + 1;
    while (end < indexed.length && indexed[end].value === indexed[start].value) end += 1;
    const rank = (start + 1 + end) / 2;
    for (let index = start; index < end; index += 1) ranks[indexed[index].index] = rank;
    start = end;
  }
  return ranks;
}

function wilsonInterval(successes, total, z = 1.959963984540054) {
  const proportion = successes / total;
  const denominator = 1 + z ** 2 / total;
  const center = (proportion + z ** 2 / (2 * total)) / denominator;
  const halfWidth =
    (z / denominator) *
    Math.sqrt((proportion * (1 - proportion)) / total + z ** 2 / (4 * total ** 2));
  return [center - halfWidth, center + halfWidth];
}

function binomialCoefficient(n, k) {
  const count = Math.min(k, n - k);
  let result = 1;
  for (let index = 1; index <= count; index += 1) {
    result = (result * (n - count + index)) / index;
  }
  return result;
}

function exactMcNemarPValue(aiOnlyCorrect, humanOnlyCorrect) {
  const discordant = aiOnlyCorrect + humanOnlyCorrect;
  const tail = Math.min(aiOnlyCorrect, humanOnlyCorrect);
  let cumulative = 0;
  for (let index = 0; index <= tail; index += 1) {
    cumulative += binomialCoefficient(discordant, index) * 0.5 ** discordant;
  }
  return Math.min(1, cumulative * 2);
}

function pairedDifferenceInterval(differences, z = 1.959963984540054) {
  const estimate = mean(differences);
  const standardError = sampleStandardDeviation(differences) / Math.sqrt(differences.length);
  return [estimate - z * standardError, estimate + z * standardError];
}

const [aiJsonPath, aiCsvPath, humanCsvPath, truthCsvPath, outputJsonPath, outputCsvPath] =
  process.argv.slice(2);
if (
  !aiJsonPath ||
  !aiCsvPath ||
  !humanCsvPath ||
  !truthCsvPath ||
  !outputJsonPath ||
  !outputCsvPath
) {
  throw new Error(
    "Usage: node scripts/analyze-full-blind-study.mjs AI_JSON AI_CSV HUMAN_CSV TRUTH_CSV OUTPUT_JSON OUTPUT_CSV",
  );
}

const ai = JSON.parse(fs.readFileSync(aiJsonPath, "utf8"));
const aiCsvRows = parseCsv(fs.readFileSync(aiCsvPath, "utf8"));
const humanRows = parseCsv(fs.readFileSync(humanCsvPath, "utf8"));
const truthRows = parseCsv(fs.readFileSync(truthCsvPath, "utf8"));
const dimensions = ["informational", "logical", "presentational", "overall"];

assert(ai.status === "completed", "AI experiment must be complete");
assert(ai.failedTasks === 0, "AI experiment contains failed tasks");
assert(ai.tasks.length === 1458, `expected 1,458 AI tasks; found ${ai.tasks.length}`);
assert(aiCsvRows.length === 324, `expected 324 AI CSV deck rows; found ${aiCsvRows.length}`);
assert(humanRows.length === 324, `expected 324 human deck rows; found ${humanRows.length}`);
assert(truthRows.length === 162, `expected 162 truth rows; found ${truthRows.length}`);

const rubricTasks = ai.tasks.filter((task) => task.taskKind === "rubric");
const classificationTasks = ai.tasks.filter((task) => task.taskKind === "classification");
assert(rubricTasks.length === 1296, `expected 1,296 rubric tasks; found ${rubricTasks.length}`);
assert(
  classificationTasks.length === 162,
  `expected 162 classification tasks; found ${classificationTasks.length}`,
);
assert(
  new Set(ai.tasks.map((task) => task.engineMetadata?.threadId)).size === ai.tasks.length,
  "each AI task must use a unique thread",
);
assert(
  classificationTasks.every(
    (task) =>
      task.engineMetadata?.scoreAccess === "none" &&
      task.engineMetadata?.groundTruthAccess === "none",
  ),
  "classification isolation metadata is incomplete",
);

const truthByPair = new Map();
const truthMetadataByPair = new Map();
for (const row of truthRows) {
  const truthSlot = row.deck_x_actual_wave === "A8" ? "X" : "Y";
  assert(!truthByPair.has(row.pair_id), `duplicate truth row for ${row.pair_id}`);
  truthByPair.set(row.pair_id, truthSlot);
  truthMetadataByPair.set(row.pair_id, row);
}

const humanByPair = new Map();
const humanDeckByKey = new Map();
for (const row of humanRows) {
  const key = `${row.pair_id}:${row.deck_slot}`;
  assert(!humanDeckByKey.has(key), `duplicate human deck row ${key}`);
  humanDeckByKey.set(key, row);
  const existing = humanByPair.get(row.pair_id);
  if (existing) {
    assert(
      existing.guessed_a8_deck_slot === row.guessed_a8_deck_slot,
      `inconsistent human pair guess for ${row.pair_id}`,
    );
  } else {
    humanByPair.set(row.pair_id, row);
  }
  const expectedActual = truthByPair.get(row.pair_id) === row.deck_slot ? "A8" : "A5";
  assert(row.actual_wave === expectedActual, `human truth mismatch for ${key}`);
  assert(
    row.actual_a8_deck_slot === truthByPair.get(row.pair_id),
    `human A8 slot mismatch for ${key}`,
  );
}
assert(humanByPair.size === 162, `expected 162 human pairs; found ${humanByPair.size}`);

const aiDeckScores = new Map();
for (const task of rubricTasks) {
  const key = `${task.pairId}:${task.blindSlot}`;
  const scoreRecord = aiDeckScores.get(key) ?? {};
  for (const result of task.result?.dimension_results ?? []) {
    assert(
      !Object.hasOwn(scoreRecord, result.dimension_id),
      `duplicate AI dimension ${result.dimension_id} for ${key}`,
    );
    scoreRecord[result.dimension_id] = result.score;
  }
  aiDeckScores.set(key, scoreRecord);
}
assert(aiDeckScores.size === 324, `expected 324 AI deck score records; found ${aiDeckScores.size}`);
for (const [key, scores] of aiDeckScores) {
  assert(
    dimensions.every((dimension) => Number.isFinite(scores[dimension])),
    `incomplete AI rubric scores for ${key}`,
  );
}

const classificationByPair = new Map();
for (const task of classificationTasks) {
  assert(!classificationByPair.has(task.pairId), `duplicate AI classification ${task.pairId}`);
  classificationByPair.set(task.pairId, task);
}
assert(classificationByPair.size === 162, "AI classifications must cover all pairs");

const aiCsvDeckByKey = new Map();
for (const row of aiCsvRows) {
  const key = `${row.pair_id}:${row.deck_slot}`;
  assert(!aiCsvDeckByKey.has(key), `duplicate AI CSV deck row ${key}`);
  aiCsvDeckByKey.set(key, row);
  const task = classificationByPair.get(row.pair_id);
  assert(task, `AI CSV contains unknown pair ${row.pair_id}`);
  assert(
    row.guessed_a8_deck_slot === task.result.guessed_a8_deck_slot,
    `AI CSV classification mismatch for ${row.pair_id}`,
  );
  for (const dimension of dimensions) {
    assert(
      Number(row[`${dimension}_1to7`]) === aiDeckScores.get(key)[dimension],
      `AI CSV ${dimension} score mismatch for ${key}`,
    );
  }
}
assert(aiCsvDeckByKey.size === 324, "AI CSV must cover all decks exactly once");

const pairRows = [...truthByPair.keys()].sort().map((pairId) => {
  const truth = truthByPair.get(pairId);
  const truthRow = truthMetadataByPair.get(pairId);
  const classification = classificationByPair.get(pairId);
  const aiGuess = classification.result.guessed_a8_deck_slot;
  const human = humanByPair.get(pairId);
  const humanGuess = human.guessed_a8_deck_slot;
  const row = {
    pair_id: pairId,
    team_name: truthRow.team_name,
    cohort: truthRow.cohort,
    actual_a8_deck_slot: truth,
    ai_guessed_a8_deck_slot: aiGuess,
    ai_correct: aiGuess === truth,
    ai_confidence_1to5: classification.result.confidence_1to5,
    ai_confidence_label: classification.result.confidence_label,
    human_guessed_a8_deck_slot: humanGuess,
    human_correct: humanGuess === truth,
    ai_human_agree: aiGuess === humanGuess,
  };
  for (const slot of ["X", "Y"]) {
    const aiScores = aiDeckScores.get(`${pairId}:${slot}`);
    const humanScores = humanDeckByKey.get(`${pairId}:${slot}`);
    for (const dimension of dimensions) {
      row[`ai_${slot.toLowerCase()}_${dimension}_1to7`] = aiScores[dimension];
      row[`human_${slot.toLowerCase()}_${dimension}_1to7`] = Number(
        humanScores[`${dimension}_1to7`],
      );
    }
  }
  return row;
});

const aiCorrectCount = pairRows.filter((row) => row.ai_correct).length;
const humanCorrectCount = pairRows.filter((row) => row.human_correct).length;
const bothCorrect = pairRows.filter((row) => row.ai_correct && row.human_correct).length;
const aiOnlyCorrect = pairRows.filter((row) => row.ai_correct && !row.human_correct).length;
const humanOnlyCorrect = pairRows.filter((row) => !row.ai_correct && row.human_correct).length;
const bothIncorrect = pairRows.filter((row) => !row.ai_correct && !row.human_correct).length;
const agreementCount = pairRows.filter((row) => row.ai_human_agree).length;
const pairedDifferences = pairRows.map(
  (row) => Number(row.ai_correct) - Number(row.human_correct),
);
const aiAccuracy = aiCorrectCount / pairRows.length;
const humanAccuracy = humanCorrectCount / pairRows.length;

const aiXRate = pairRows.filter((row) => row.ai_guessed_a8_deck_slot === "X").length / pairRows.length;
const humanXRate =
  pairRows.filter((row) => row.human_guessed_a8_deck_slot === "X").length / pairRows.length;
const truthXRate = pairRows.filter((row) => row.actual_a8_deck_slot === "X").length / pairRows.length;
const expectedAgreement = aiXRate * humanXRate + (1 - aiXRate) * (1 - humanXRate);
const observedAgreement = agreementCount / pairRows.length;
const cohenKappa = (observedAgreement - expectedAgreement) / (1 - expectedAgreement);

const confidenceCalibration = [1, 2, 3, 4, 5].map((confidence) => {
  const rows = pairRows.filter((row) => row.ai_confidence_1to5 === confidence);
  const correct = rows.filter((row) => row.ai_correct).length;
  return {
    confidence,
    label:
      rows[0]?.ai_confidence_label ??
      ["Very uncertain", "Somewhat uncertain", "Moderate", "Confident", "Very confident"][
        confidence - 1
      ],
    pairs: rows.length,
    correct,
    incorrect: rows.length - correct,
    observedAccuracy: rows.length ? correct / rows.length : null,
  };
});

const correctnessByTruthSlot = ["X", "Y"].map((slot) => {
  const rows = pairRows.filter((row) => row.actual_a8_deck_slot === slot);
  return {
    actualA8Slot: slot,
    pairs: rows.length,
    aiCorrect: rows.filter((row) => row.ai_correct).length,
    aiAccuracy: mean(rows.map((row) => Number(row.ai_correct))),
    humanCorrect: rows.filter((row) => row.human_correct).length,
    humanAccuracy: mean(rows.map((row) => Number(row.human_correct))),
  };
});

const scoreComparison = [];
const scoreDistributions = [];
for (const dimension of dimensions) {
  const aiScores = [];
  const humanScores = [];
  const aiA8MinusA5 = [];
  const humanA8MinusA5 = [];
  for (const row of pairRows) {
    const truthSlot = row.actual_a8_deck_slot.toLowerCase();
    const a5Slot = truthSlot === "x" ? "y" : "x";
    aiA8MinusA5.push(
      row[`ai_${truthSlot}_${dimension}_1to7`] - row[`ai_${a5Slot}_${dimension}_1to7`],
    );
    humanA8MinusA5.push(
      row[`human_${truthSlot}_${dimension}_1to7`] -
        row[`human_${a5Slot}_${dimension}_1to7`],
    );
    for (const slot of ["x", "y"]) {
      aiScores.push(row[`ai_${slot}_${dimension}_1to7`]);
      humanScores.push(row[`human_${slot}_${dimension}_1to7`]);
    }
  }
  const signedDifferences = aiScores.map((score, index) => score - humanScores[index]);
  const absoluteDifferences = signedDifferences.map(Math.abs);
  scoreComparison.push({
    dimension,
    dimensionLabel: dimension[0].toUpperCase() + dimension.slice(1),
    deckComparisons: aiScores.length,
    aiMean: mean(aiScores),
    humanMean: mean(humanScores),
    meanBiasAiMinusHuman: mean(signedDifferences),
    meanAbsoluteDifference: mean(absoluteDifferences),
    rootMeanSquaredDifference: Math.sqrt(mean(signedDifferences.map((value) => value ** 2))),
    exactAgreementRate: mean(absoluteDifferences.map((value) => Number(value === 0))),
    withinOneRate: mean(absoluteDifferences.map((value) => Number(value <= 1))),
    pearsonCorrelation: correlation(aiScores, humanScores),
    spearmanCorrelation: correlation(averageRanks(aiScores), averageRanks(humanScores)),
    aiMeanActualA8MinusA5: mean(aiA8MinusA5),
    humanMeanActualA8MinusA5: mean(humanA8MinusA5),
  });
  for (const rater of ["AI", "Human"]) {
    const scores = rater === "AI" ? aiScores : humanScores;
    for (let score = 1; score <= 7; score += 1) {
      const count = scores.filter((value) => value === score).length;
      scoreDistributions.push({
        dimension: dimension[0].toUpperCase() + dimension.slice(1),
        rater,
        score,
        count,
        share: count / scores.length,
      });
    }
  }
}

const allDurations = ai.tasks.map((task) => task.engineMetadata.durationMs);
const rubricDurations = rubricTasks.map((task) => task.engineMetadata.durationMs);
const classificationDurations = classificationTasks.map(
  (task) => task.engineMetadata.durationMs,
);
const tokenTotal = (field) =>
  ai.tasks.reduce(
    (sum, task) => sum + (task.engineMetadata?.tokenUsage?.total?.[field] ?? 0),
    0,
  );
const wallTimeMs = new Date(ai.completedAt).getTime() - new Date(ai.createdAt).getTime();
const documentPages = new Map();
for (const task of rubricTasks) {
  documentPages.set(
    `${task.pairId}:${task.blindSlot}`,
    task.engineMetadata.renderedPageCount,
  );
}
const unavailableTextDecks = new Set(
  rubricTasks
    .filter((task) => task.engineMetadata.textExtractionAvailable === false)
    .map((task) => `${task.pairId}:${task.blindSlot}`),
);

const analysis = {
  generatedAt: new Date().toISOString(),
  validationStatus: "ready_to_share_with_caveats",
  sources: {
    aiJson: path.basename(aiJsonPath),
    aiCsv: path.basename(aiCsvPath),
    humanCsv: path.basename(humanCsvPath),
    truthCsv: path.basename(truthCsvPath),
  },
  protocol: {
    model: ai.model,
    reasoningEffort: "medium",
    promptVariants: 1,
    reviewerPersonas: 1,
    reviewerPersonaName: "Neutral Blind Reviewer",
    rubricDimensions: dimensions.length,
    dimensionNames: dimensions,
    repetitionsPerTask: 1,
    representation: ai.documentRepresentation,
    classificationScoreAccess: "none",
    classificationGroundTruthAccess: "none",
  },
  population: {
    pairs: pairRows.length,
    decks: pairRows.length * 2,
    tasks: ai.tasks.length,
    rubricTasks: rubricTasks.length,
    classificationTasks: classificationTasks.length,
    totalUniqueRenderedPages: [...documentPages.values()].reduce((sum, value) => sum + value, 0),
    decksWithoutMachineReadableText: unavailableTextDecks.size,
  },
  classification: {
    ai: {
      correct: aiCorrectCount,
      incorrect: pairRows.length - aiCorrectCount,
      accuracy: aiAccuracy,
      wilson95: wilsonInterval(aiCorrectCount, pairRows.length),
      guessedXRate: aiXRate,
      meanConfidence: mean(pairRows.map((row) => row.ai_confidence_1to5)),
      meanConfidenceWhenCorrect: mean(
        pairRows.filter((row) => row.ai_correct).map((row) => row.ai_confidence_1to5),
      ),
      meanConfidenceWhenIncorrect: mean(
        pairRows.filter((row) => !row.ai_correct).map((row) => row.ai_confidence_1to5),
      ),
      confidenceFiveErrors: pairRows.filter(
        (row) => !row.ai_correct && row.ai_confidence_1to5 === 5,
      ).length,
    },
    human: {
      correct: humanCorrectCount,
      incorrect: pairRows.length - humanCorrectCount,
      accuracy: humanAccuracy,
      wilson95: wilsonInterval(humanCorrectCount, pairRows.length),
      guessedXRate: humanXRate,
    },
    truth: { actualXRate: truthXRate },
    pairedComparison: {
      accuracyDifference: aiAccuracy - humanAccuracy,
      difference95: pairedDifferenceInterval(pairedDifferences),
      bothCorrect,
      aiOnlyCorrect,
      humanOnlyCorrect,
      bothIncorrect,
      exactMcNemarPValue: exactMcNemarPValue(aiOnlyCorrect, humanOnlyCorrect),
    },
    agreement: {
      count: agreementCount,
      rate: observedAgreement,
      expectedByMarginals: expectedAgreement,
      cohenKappa,
    },
    confidenceCalibration,
    correctnessByTruthSlot,
  },
  scoring: {
    comparisonByDimension: scoreComparison,
    distributions: scoreDistributions,
  },
  execution: {
    configuredConcurrency: 20,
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
    },
  },
  auditChecks: {
    aiTaskCount: true,
    aiCsvDeckRowCount: true,
    aiCsvMatchesRawJson: true,
    humanDeckRowCount: true,
    truthPairRowCount: true,
    completePairCoverage: true,
    uniqueThreadPerTask: true,
    classifierIsolationMetadata: true,
    noRetries: ai.tasks.every((task) => task.attemptCount === 1),
    noFailures: ai.failedTasks === 0,
    humanTruthFieldsMatchAdminKey: true,
  },
  pairRows,
};

fs.mkdirSync(path.dirname(outputJsonPath), { recursive: true });
fs.writeFileSync(outputJsonPath, `${JSON.stringify(analysis, null, 2)}\n`);
writeCsv(outputCsvPath, pairRows, Object.keys(pairRows[0]));
console.log(
  JSON.stringify(
    {
      validationStatus: analysis.validationStatus,
      population: analysis.population,
      classification: analysis.classification,
      scoring: analysis.scoring.comparisonByDimension,
      execution: analysis.execution,
      auditChecks: analysis.auditChecks,
      outputs: { outputJsonPath, outputCsvPath },
    },
    null,
    2,
  ),
);
