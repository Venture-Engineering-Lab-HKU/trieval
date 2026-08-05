import fs from "node:fs";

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

function percentile(values, probability) {
  const sorted = [...values].sort((left, right) => left - right);
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function interval95(values) {
  const estimate = mean(values);
  const halfWidth = 1.959963984540054 * sampleStandardDeviation(values) / Math.sqrt(values.length);
  return [estimate - halfWidth, estimate + halfWidth];
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits));
}

function proportion(count, total) {
  return total ? count / total : 0;
}

const [humanPath, aiPath, truthPath, outputPath] = process.argv.slice(2);
if (!humanPath || !aiPath || !truthPath || !outputPath) {
  throw new Error(
    "Usage: node scripts/analyze-score-sequence-effects.mjs HUMAN_CSV AI_CSV TRUTH_CSV OUTPUT_JSON",
  );
}

const humanRows = parseCsv(fs.readFileSync(humanPath, "utf8"));
const aiRows = parseCsv(fs.readFileSync(aiPath, "utf8"));
const truthRows = parseCsv(fs.readFileSync(truthPath, "utf8"));
assert(humanRows.length === 324, `expected 324 human rows; found ${humanRows.length}`);
assert(aiRows.length === 324, `expected 324 AI rows; found ${aiRows.length}`);
assert(truthRows.length === 162, `expected 162 truth rows; found ${truthRows.length}`);

const fields = [
  "informational_1to7",
  "logical_1to7",
  "presentational_1to7",
  "overall_1to7",
];
const fieldLabels = ["Informational", "Logical", "Presentational", "Overall"];
const truthByPair = new Map(
  truthRows.map((row) => [row.pair_id, row.deck_x_actual_wave === "A8" ? "X" : "Y"]),
);

function summarizeRows(label, rows) {
  const decks = rows.map((row) => ({
    pairId: row.pair_id,
    slot: row.deck_slot,
    scores: fields.map((field) => Number(row[field])),
  }));
  for (const deck of decks) {
    assert(deck.scores.every((score) => Number.isInteger(score) && score >= 1 && score <= 7),
      `${label} has an invalid score for ${deck.pairId}:${deck.slot}`);
  }

  const allScores = decks.flatMap((deck) => deck.scores);
  const scoreCounts = Array.from({ length: 7 }, (_, index) => ({
    score: index + 1,
    count: allScores.filter((value) => value === index + 1).length,
    share: proportion(allScores.filter((value) => value === index + 1).length, allScores.length),
  }));

  const deckStats = decks.map((deck) => {
    const firstThree = deck.scores.slice(0, 3);
    return {
      ...deck,
      rangeFirstThree: Math.max(...firstThree) - Math.min(...firstThree),
      rangeAllFour: Math.max(...deck.scores) - Math.min(...deck.scores),
      uniqueFirstThree: new Set(firstThree).size,
      uniqueAllFour: new Set(deck.scores).size,
      overallMinusMeanTraits: deck.scores[3] - mean(firstThree),
    };
  });

  function transitionSummary(endIndex) {
    const transitions = [];
    for (const deck of decks) {
      for (let index = 0; index < endIndex; index += 1) {
        transitions.push({
          from: deck.scores[index],
          to: deck.scores[index + 1],
          difference: deck.scores[index + 1] - deck.scores[index],
          absoluteDifference: Math.abs(deck.scores[index + 1] - deck.scores[index]),
          transition: `${fieldLabels[index]} to ${fieldLabels[index + 1]}`,
        });
      }
    }
    return {
      count: transitions.length,
      meanAbsoluteDifference: round(mean(transitions.map((row) => row.absoluteDifference))),
      exactMatchRate: round(proportion(transitions.filter((row) => row.difference === 0).length, transitions.length)),
      withinOneRate: round(proportion(transitions.filter((row) => row.absoluteDifference <= 1).length, transitions.length)),
      previousNextCorrelation: round(correlation(transitions.map((row) => row.from), transitions.map((row) => row.to))),
      upwardRate: round(proportion(transitions.filter((row) => row.difference > 0).length, transitions.length)),
      unchangedRate: round(proportion(transitions.filter((row) => row.difference === 0).length, transitions.length)),
      downwardRate: round(proportion(transitions.filter((row) => row.difference < 0).length, transitions.length)),
      byTransition: Array.from(new Set(transitions.map((row) => row.transition))).map((transition) => {
        const selected = transitions.filter((row) => row.transition === transition);
        return {
          transition,
          count: selected.length,
          meanAbsoluteDifference: round(mean(selected.map((row) => row.absoluteDifference))),
          exactMatchRate: round(proportion(selected.filter((row) => row.difference === 0).length, selected.length)),
          withinOneRate: round(proportion(selected.filter((row) => row.absoluteDifference <= 1).length, selected.length)),
          correlation: round(correlation(selected.map((row) => row.from), selected.map((row) => row.to))),
        };
      }),
    };
  }

  const adjacentTraitDistances = deckStats.flatMap((deck) => [
    Math.abs(deck.scores[0] - deck.scores[1]),
    Math.abs(deck.scores[1] - deck.scores[2]),
  ]);
  const nonAdjacentTraitDistances = deckStats.map((deck) => Math.abs(deck.scores[0] - deck.scores[2]));

  const rowsByPair = new Map();
  for (const row of rows) {
    const current = rowsByPair.get(row.pair_id) ?? [];
    current.push(row);
    rowsByPair.set(row.pair_id, current);
  }
  assert(rowsByPair.size === 162, `${label} must cover 162 pairs`);
  const pairChoices = [];
  for (const [pairId, pairRows] of rowsByPair) {
    assert(pairRows.length === 2, `${label} pair ${pairId} must contain two decks`);
    const truthSlot = truthByPair.get(pairId);
    const guessedSlot = pairRows[0].guessed_a8_deck_slot;
    assert(truthSlot === "X" || truthSlot === "Y", `missing truth for ${pairId}`);
    assert(guessedSlot === "X" || guessedSlot === "Y", `${label} missing guess for ${pairId}`);
    const scoreBySlot = new Map(pairRows.map((row) => [
      row.deck_slot,
      fields.map((field) => Number(row[field])),
    ]));
    const meanBySlot = new Map(Array.from(scoreBySlot, ([slot, scores]) => [slot, mean(scores)]));
    const otherSlot = guessedSlot === "X" ? "Y" : "X";
    const guessedMargin = meanBySlot.get(guessedSlot) - meanBySlot.get(otherSlot);
    const actualA8Mean = meanBySlot.get(truthSlot);
    const actualA5Mean = meanBySlot.get(truthSlot === "X" ? "Y" : "X");
    pairChoices.push({
      pairId,
      truthSlot,
      guessedSlot,
      correct: guessedSlot === truthSlot,
      confidence: Number(pairRows[0].guess_confidence_1to5),
      guessedMargin,
      absoluteDeckGap: Math.abs(meanBySlot.get("X") - meanBySlot.get("Y")),
      actualA8MinusA5: actualA8Mean - actualA5Mean,
      selectedHigher: guessedMargin > 0,
      selectedTie: guessedMargin === 0,
      selectedLower: guessedMargin < 0,
    });
  }

  const correctChoices = pairChoices.filter((row) => row.correct);
  const incorrectChoices = pairChoices.filter((row) => !row.correct);
  const confidenceLevels = Array.from(new Set(pairChoices.map((row) => row.confidence)))
    .sort((left, right) => left - right)
    .map((confidence) => {
      const selected = pairChoices.filter((row) => row.confidence === confidence);
      return {
        confidence,
        count: selected.length,
        correct: selected.filter((row) => row.correct).length,
        accuracy: round(proportion(selected.filter((row) => row.correct).length, selected.length)),
      };
    });

  return {
    label,
    deckCount: decks.length,
    pairCount: pairChoices.length,
    scoreScale: { min: Math.min(...allScores), max: Math.max(...allScores) },
    scoreMean: round(mean(allScores)),
    scoreStandardDeviation: round(sampleStandardDeviation(allScores)),
    scoreCounts,
    firstThreeTraits: {
      meanWithinDeckRange: round(mean(deckStats.map((row) => row.rangeFirstThree))),
      allEqualRate: round(proportion(deckStats.filter((row) => row.rangeFirstThree === 0).length, deckStats.length)),
      withinOneRate: round(proportion(deckStats.filter((row) => row.rangeFirstThree <= 1).length, deckStats.length)),
      rangeAtLeastTwoRate: round(proportion(deckStats.filter((row) => row.rangeFirstThree >= 2).length, deckStats.length)),
      meanUniqueScores: round(mean(deckStats.map((row) => row.uniqueFirstThree))),
      adjacentMeanAbsoluteDifference: round(mean(adjacentTraitDistances)),
      nonAdjacentMeanAbsoluteDifference: round(mean(nonAdjacentTraitDistances)),
      adjacentMinusNonAdjacent: round(mean(adjacentTraitDistances) - mean(nonAdjacentTraitDistances)),
    },
    allFourDimensions: {
      meanWithinDeckRange: round(mean(deckStats.map((row) => row.rangeAllFour))),
      allEqualRate: round(proportion(deckStats.filter((row) => row.rangeAllFour === 0).length, deckStats.length)),
      withinOneRate: round(proportion(deckStats.filter((row) => row.rangeAllFour <= 1).length, deckStats.length)),
      rangeAtLeastTwoRate: round(proportion(deckStats.filter((row) => row.rangeAllFour >= 2).length, deckStats.length)),
      meanUniqueScores: round(mean(deckStats.map((row) => row.uniqueAllFour))),
      meanAbsoluteOverallMinusTraitMean: round(mean(deckStats.map((row) => Math.abs(row.overallMinusMeanTraits)))),
    },
    traitTransitions: transitionSummary(2),
    allTransitions: transitionSummary(3),
    pairChoice: {
      correct: correctChoices.length,
      incorrect: incorrectChoices.length,
      accuracy: round(proportion(correctChoices.length, pairChoices.length)),
      meanAbsoluteDeckGap: round(mean(pairChoices.map((row) => row.absoluteDeckGap))),
      meanAbsoluteDeckGapWhenCorrect: round(mean(correctChoices.map((row) => row.absoluteDeckGap))),
      meanAbsoluteDeckGapWhenIncorrect: round(mean(incorrectChoices.map((row) => row.absoluteDeckGap))),
      incorrectWithGapAtMostHalfRate: round(proportion(incorrectChoices.filter((row) => row.absoluteDeckGap <= 0.5).length, incorrectChoices.length)),
      selectedHigherRate: round(proportion(pairChoices.filter((row) => row.selectedHigher).length, pairChoices.length)),
      selectedTieRate: round(proportion(pairChoices.filter((row) => row.selectedTie).length, pairChoices.length)),
      selectedLowerRate: round(proportion(pairChoices.filter((row) => row.selectedLower).length, pairChoices.length)),
      meanActualA8MinusA5Score: round(mean(pairChoices.map((row) => row.actualA8MinusA5))),
      confidenceLevels,
    },
    deckStats,
    pairChoices,
  };
}

const human = summarizeRows("Human", humanRows);
const ai = summarizeRows("AI", aiRows);

function summarizeHumanPace(rows) {
  const uniquePairs = new Map();
  for (const row of rows) {
    if (!uniquePairs.has(row.pair_id)) uniquePairs.set(row.pair_id, row);
  }
  const ordered = Array.from(uniquePairs.values())
    .map((row) => ({
      pairId: row.pair_id,
      completedAt: Date.parse(row.pair_completed_at),
      correct: row.guessed_a8_deck_slot === truthByPair.get(row.pair_id),
    }))
    .sort((left, right) => left.completedAt - right.completedAt);
  assert(ordered.every((row) => Number.isFinite(row.completedAt)), "human completion timestamps are incomplete");

  const intervals = ordered.slice(1).map((row, index) => ({
    ...row,
    secondsSincePriorCompletion: (row.completedAt - ordered[index].completedAt) / 1000,
  }));
  const active = intervals.filter(
    (row) => row.secondsSincePriorCompletion > 0 && row.secondsSincePriorCompletion <= 1800,
  );
  const seconds = active.map((row) => row.secondsSincePriorCompletion);
  const bucketDefinitions = [
    { label: "2 minutes or less", min: 0, max: 120 },
    { label: "Over 2 to 5 minutes", min: 120, max: 300 },
    { label: "Over 5 to 10 minutes", min: 300, max: 600 },
    { label: "Over 10 to 30 minutes", min: 600, max: 1800 },
  ];
  const buckets = bucketDefinitions.map((bucket) => {
    const selected = active.filter(
      (row) => row.secondsSincePriorCompletion > bucket.min && row.secondsSincePriorCompletion <= bucket.max,
    );
    return {
      bucket: bucket.label,
      pairs: selected.length,
      correct: selected.filter((row) => row.correct).length,
      accuracy: selected.length
        ? round(proportion(selected.filter((row) => row.correct).length, selected.length))
        : null,
    };
  });
  return {
    timestampCoveragePairs: ordered.length,
    observationWindowHours: round((ordered.at(-1).completedAt - ordered[0].completedAt) / 3_600_000),
    activeIntervalDefinition: "Time between consecutive pair-completion timestamps greater than 0 and no more than 30 minutes; the first pair of each session is excluded.",
    activeIntervals: active.length,
    excludedSessionBreakOrDuplicateIntervals: intervals.length - active.length,
    medianSecondsBetweenCompletions: round(percentile(seconds, 0.5)),
    p25SecondsBetweenCompletions: round(percentile(seconds, 0.25)),
    p75SecondsBetweenCompletions: round(percentile(seconds, 0.75)),
    p90SecondsBetweenCompletions: round(percentile(seconds, 0.9)),
    completedWithinTwoMinutesRate: round(proportion(active.filter((row) => row.secondsSincePriorCompletion <= 120).length, active.length)),
    completedWithinFiveMinutesRate: round(proportion(active.filter((row) => row.secondsSincePriorCompletion <= 300).length, active.length)),
    buckets,
    limitation: "Completion gaps are only a pace proxy. They do not measure active reading time, interruptions, start time for the first pair in a session, or which pages were viewed.",
  };
}

const humanPace = summarizeHumanPace(humanRows);
const deckByKey = (summary) => new Map(summary.deckStats.map((row) => [`${row.pairId}:${row.slot}`, row]));
const humanDecks = deckByKey(human);
const aiDecks = deckByKey(ai);
const pairedRangeDifferencesFirstThree = [];
const pairedRangeDifferencesAllFour = [];
for (const [key, humanDeck] of humanDecks) {
  const aiDeck = aiDecks.get(key);
  assert(aiDeck, `AI deck missing ${key}`);
  pairedRangeDifferencesFirstThree.push(humanDeck.rangeFirstThree - aiDeck.rangeFirstThree);
  pairedRangeDifferencesAllFour.push(humanDeck.rangeAllFour - aiDeck.rangeAllFour);
}

const [firstThreeLow, firstThreeHigh] = interval95(pairedRangeDifferencesFirstThree);
const [allFourLow, allFourHigh] = interval95(pairedRangeDifferencesAllFour);
const compactSummary = (summary) => {
  const { deckStats: _deckStats, pairChoices: _pairChoices, ...rest } = summary;
  return rest;
};

const output = {
  generatedAt: new Date().toISOString(),
  population: { pairs: 162, decks: 324, scoreDimensions: 4 },
  human: compactSummary(human),
  ai: compactSummary(ai),
  pairedComparison: {
    humanMinusAiMeanRangeFirstThree: round(mean(pairedRangeDifferencesFirstThree)),
    humanMinusAiMeanRangeFirstThree95: [round(firstThreeLow), round(firstThreeHigh)],
    humanMinusAiMeanRangeAllFour: round(mean(pairedRangeDifferencesAllFour)),
    humanMinusAiMeanRangeAllFour95: [round(allFourLow), round(allFourHigh)],
  },
  humanPace,
  interpretationGuardrail: "Score similarity is compatible with sequential anchoring or halo, but it is not causal proof because genuine deck quality can affect multiple dimensions. AI dimensions were scored in independent tasks, providing a useful non-sequential comparison rather than an experimental control for the human review.",
};

fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify({
  outputPath,
  humanFirstThree: output.human.firstThreeTraits,
  aiFirstThree: output.ai.firstThreeTraits,
  humanTransitions: output.human.traitTransitions,
  aiTransitions: output.ai.traitTransitions,
  humanChoice: output.human.pairChoice,
  aiChoice: output.ai.pairChoice,
  humanPace: output.humanPace,
}, null, 2));
