#!/usr/bin/env node

import fs from 'node:fs/promises'
import path from 'node:path'

const ROOT = process.cwd()
const INPUTS = [
  {
    id: 'GPT Terra',
    file: path.resolve(
      ROOT,
      'reports/trieval-experiment/full-baseline/openai/shared-7deck-baseline/results.jsonl',
    ),
  },
  {
    id: 'Gemini',
    file: path.resolve(
      ROOT,
      'reports/trieval-experiment/full-baseline/gemini/shared-7deck-baseline/results.jsonl',
    ),
  },
]
const OUTPUT_DIR = path.resolve(
  ROOT,
  'reports/trieval-experiment/gpt-gemini-score-mixing',
)

const RUBRICS = [
  ['investor_readiness', 'Investor readiness'],
  ['evidence_traction', 'Evidence & traction'],
  ['narrative_emotion', 'Narrative & emotion'],
  ['risk_execution', 'Risk & execution'],
  ['visual_deck_quality', 'Visual deck quality'],
]

const round = (value, digits = 1) => {
  const scale = 10 ** digits
  return Math.round((value + Number.EPSILON) * scale) / scale
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

const mean = (values) =>
  values.reduce((total, value) => total + value, 0) / values.length

const populationSd = (values) => {
  const average = mean(values)
  return Math.sqrt(
    values.reduce((total, value) => total + (value - average) ** 2, 0) /
      values.length,
  )
}

const band = (score) => {
  if (score < 50) return 'low'
  if (score < 65) return 'middle'
  return 'high'
}

const csvCell = (value) => {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

const toCsv = (rows, columns) => {
  const header = columns.map(([key, label]) => csvCell(label ?? key)).join(',')
  const body = rows.map((row) =>
    columns.map(([key]) => csvCell(row[key])).join(','),
  )
  return `${[header, ...body].join('\n')}\n`
}

const loadJsonl = async (file) => {
  const text = await fs.readFile(file, 'utf8')
  return text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

const loaded = []
for (const input of INPUTS) {
  const allRows = await loadJsonl(input.file)
  const rows = allRows.filter((row) => row.ok === true)
  loaded.push({
    ...input,
    allRows,
    rows,
    excluded: allRows.length - rows.length,
  })
}

const deckOrder = [
  ...new Set(
    loaded.flatMap(({ rows }) => rows.map((row) => row.config.deck_id)),
  ),
].sort()

const modelDeckRows = []
const rubricRows = []
const modelSummaryRows = []

for (const model of loaded) {
  const allEvaluationRanges = []

  for (const deckId of deckOrder) {
    const rows = model.rows.filter((row) => row.config.deck_id === deckId)
    const teamName = rows[0]?.config.team_name ?? deckId
    const medians = {}
    const medianCells = {}

    for (const [rubricId, rubricName] of RUBRICS) {
      const values = rows.map(
        (row) => row.result.rubrics[rubricId].score,
      )
      const rubricMedian = median(values)
      medians[rubricId] = rubricMedian
      medianCells[rubricId] =
        `${round(rubricMedian)} [${Math.min(...values)}–${Math.max(...values)}]`
      rubricRows.push({
        model: model.id,
        deck_id: deckId,
        deck: teamName,
        rubric_id: rubricId,
        rubric: rubricName,
        n: values.length,
        median: round(rubricMedian),
        min: Math.min(...values),
        max: Math.max(...values),
        range: round(Math.max(...values) - Math.min(...values)),
        sd: round(populationSd(values)),
        low_count: values.filter((value) => band(value) === 'low').length,
        middle_count: values.filter((value) => band(value) === 'middle').length,
        high_count: values.filter((value) => band(value) === 'high').length,
      })
    }

    const evaluationRanges = rows.map((row) => {
      const scores = RUBRICS.map(
        ([rubricId]) => row.result.rubrics[rubricId].score,
      )
      return Math.max(...scores) - Math.min(...scores)
    })
    allEvaluationRanges.push(...evaluationRanges)

    const rubricMedianValues = Object.values(medians)
    const rubricPairGaps = []
    for (let left = 0; left < rubricMedianValues.length; left += 1) {
      for (
        let right = left + 1;
        right < rubricMedianValues.length;
        right += 1
      ) {
        rubricPairGaps.push(
          Math.abs(rubricMedianValues[left] - rubricMedianValues[right]),
        )
      }
    }
    const bandCounts = {
      low: rubricMedianValues.filter((value) => band(value) === 'low').length,
      middle: rubricMedianValues.filter(
        (value) => band(value) === 'middle',
      ).length,
      high: rubricMedianValues.filter((value) => band(value) === 'high').length,
    }

    modelDeckRows.push({
      model: model.id,
      deck_id: deckId,
      deck: teamName,
      n: rows.length,
      ...medianCells,
      rubric_median_range: round(
        Math.max(...rubricMedianValues) - Math.min(...rubricMedianValues),
      ),
      unique_rubric_medians: new Set(
        rubricMedianValues.map((value) => round(value)),
      ).size,
      rubric_pairs_different: rubricPairGaps.filter((value) => value > 0)
        .length,
      rubric_pairs_10_plus: rubricPairGaps.filter((value) => value >= 10)
        .length,
      rubric_pairs_20_plus: rubricPairGaps.filter((value) => value >= 20)
        .length,
      low_middle_high: `${bandCounts.low}/${bandCounts.middle}/${bandCounts.high}`,
      bands_used: Object.values(bandCounts).filter((count) => count > 0).length,
      median_evaluation_range: round(median(evaluationRanges)),
      min_evaluation_range: round(Math.min(...evaluationRanges)),
      max_evaluation_range: round(Math.max(...evaluationRanges)),
    })
  }

  modelSummaryRows.push({
    model: model.id,
    successful_evaluations: model.rows.length,
    excluded_failed_attempts: model.excluded,
    median_evaluation_range: round(median(allEvaluationRanges)),
    min_evaluation_range: round(Math.min(...allEvaluationRanges)),
    max_evaluation_range: round(Math.max(...allEvaluationRanges)),
    compressed_under_10: allEvaluationRanges.filter((value) => value < 10)
      .length,
    moderate_10_to_19_9: allEvaluationRanges.filter(
      (value) => value >= 10 && value < 20,
    ).length,
    differentiated_20_plus: allEvaluationRanges.filter((value) => value >= 20)
      .length,
  })
}

const gapRows = []
for (const deckId of deckOrder) {
  for (const [rubricId, rubricName] of RUBRICS) {
    const gpt = rubricRows.find(
      (row) =>
        row.model === 'GPT Terra' &&
        row.deck_id === deckId &&
        row.rubric_id === rubricId,
    )
    const gemini = rubricRows.find(
      (row) =>
        row.model === 'Gemini' &&
        row.deck_id === deckId &&
        row.rubric_id === rubricId,
    )
    const difference = gemini.median - gpt.median
    gapRows.push({
      deck_id: deckId,
      deck: gpt.deck,
      rubric_id: rubricId,
      rubric: rubricName,
      gpt_median: gpt.median,
      gemini_median: gemini.median,
      gemini_minus_gpt: round(difference),
      absolute_gap: round(Math.abs(difference)),
      higher_model:
        difference > 0 ? 'Gemini' : difference < 0 ? 'GPT Terra' : 'Tie',
      gpt_band: band(gpt.median),
      gemini_band: band(gemini.median),
      band_disagreement: band(gpt.median) === band(gemini.median) ? 'No' : 'Yes',
    })
  }
}

const rowKey = (row) =>
  [
    row.config.deck_id,
    row.config.judge_type,
    row.config.repeat,
  ].join('|')

const successfulByModel = new Map(
  loaded.map((model) => [
    model.id,
    new Map(model.rows.map((row) => [rowKey(row), row])),
  ]),
)

const pairedGaps = []
for (const [key, gptRow] of successfulByModel.get('GPT Terra')) {
  const geminiRow = successfulByModel.get('Gemini').get(key)
  if (!geminiRow) continue
  for (const [rubricId, rubricName] of RUBRICS) {
    const gptScore = gptRow.result.rubrics[rubricId].score
    const geminiScore = geminiRow.result.rubrics[rubricId].score
    pairedGaps.push({
      deck_id: gptRow.config.deck_id,
      deck: gptRow.config.team_name,
      judge_type: gptRow.config.judge_type,
      repeat: gptRow.config.repeat,
      rubric: rubricName,
      gpt_score: gptScore,
      gemini_score: geminiScore,
      gap: geminiScore - gptScore,
      absolute_gap: Math.abs(geminiScore - gptScore),
      pass_fail_disagreement:
        (gptScore >= 50) !== (geminiScore >= 50),
    })
  }
}

const deckGapSummaryRows = deckOrder.map((deckId) => {
  const rows = gapRows.filter((row) => row.deck_id === deckId)
  return {
    deck_id: deckId,
    deck: rows[0].deck,
    median_absolute_model_gap: round(median(rows.map((row) => row.absolute_gap))),
    largest_absolute_model_gap: round(
      Math.max(...rows.map((row) => row.absolute_gap)),
    ),
    gemini_higher: rows.filter((row) => row.higher_model === 'Gemini').length,
    gpt_higher: rows.filter((row) => row.higher_model === 'GPT Terra').length,
    ties: rows.filter((row) => row.higher_model === 'Tie').length,
    rubric_band_disagreements: rows.filter(
      (row) => row.band_disagreement === 'Yes',
    ).length,
  }
})

const rubricGapSummaryRows = RUBRICS.map(([rubricId, rubricName]) => {
  const rows = gapRows.filter((row) => row.rubric_id === rubricId)
  return {
    rubric_id: rubricId,
    rubric: rubricName,
    median_absolute_model_gap: round(median(rows.map((row) => row.absolute_gap))),
    largest_absolute_model_gap: round(
      Math.max(...rows.map((row) => row.absolute_gap)),
    ),
    gemini_higher: rows.filter((row) => row.higher_model === 'Gemini').length,
    gpt_higher: rows.filter((row) => row.higher_model === 'GPT Terra').length,
    ties: rows.filter((row) => row.higher_model === 'Tie').length,
    rubric_band_disagreements: rows.filter(
      (row) => row.band_disagreement === 'Yes',
    ).length,
  }
})

const allMedianBands = Object.fromEntries(
  loaded.map((model) => {
    const rows = rubricRows.filter((row) => row.model === model.id)
    return [
      model.id,
      {
        low: rows.filter((row) => band(row.median) === 'low').length,
        middle: rows.filter((row) => band(row.median) === 'middle').length,
        high: rows.filter((row) => band(row.median) === 'high').length,
      },
    ]
  }),
)

const deckProfileSpread = Object.fromEntries(
  loaded.map((model) => {
    const rows = modelDeckRows.filter((row) => row.model === model.id)
    return [
      model.id,
      {
        median: round(median(rows.map((row) => row.rubric_median_range))),
        min: Math.min(...rows.map((row) => row.rubric_median_range)),
        max: Math.max(...rows.map((row) => row.rubric_median_range)),
        rubric_pairs_10_plus: rows.reduce(
          (total, row) => total + row.rubric_pairs_10_plus,
          0,
        ),
        rubric_pairs_20_plus: rows.reduce(
          (total, row) => total + row.rubric_pairs_20_plus,
          0,
        ),
      },
    ]
  }),
)

const crossModelSummary = {
  deck_rubric_comparisons: gapRows.length,
  gemini_higher: gapRows.filter((row) => row.higher_model === 'Gemini').length,
  gpt_higher: gapRows.filter((row) => row.higher_model === 'GPT Terra').length,
  ties: gapRows.filter((row) => row.higher_model === 'Tie').length,
  gap_under_5: gapRows.filter((row) => row.absolute_gap < 5).length,
  gap_5_to_9_9: gapRows.filter(
    (row) => row.absolute_gap >= 5 && row.absolute_gap < 10,
  ).length,
  gap_10_plus: gapRows.filter((row) => row.absolute_gap >= 10).length,
  median_absolute_gap: round(median(gapRows.map((row) => row.absolute_gap))),
  maximum_absolute_gap: round(
    Math.max(...gapRows.map((row) => row.absolute_gap)),
  ),
  rubric_band_disagreements: gapRows.filter(
    (row) => row.band_disagreement === 'Yes',
  ).length,
  paired_score_comparisons: pairedGaps.length,
  paired_gemini_higher: pairedGaps.filter((row) => row.gap > 0).length,
  paired_gpt_higher: pairedGaps.filter((row) => row.gap < 0).length,
  paired_ties: pairedGaps.filter((row) => row.gap === 0).length,
  paired_pass_fail_disagreements: pairedGaps.filter(
    (row) => row.pass_fail_disagreement,
  ).length,
  paired_median_absolute_gap: round(
    median(pairedGaps.map((row) => row.absolute_gap)),
  ),
  deck_profile_spread: deckProfileSpread,
  median_band_mix: allMedianBands,
}

await fs.mkdir(OUTPUT_DIR, { recursive: true })

await Promise.all([
  fs.writeFile(
    path.join(OUTPUT_DIR, 'deck-model-separation.csv'),
    toCsv(modelDeckRows, [
      ['model', 'Model'],
      ['deck_id', 'Deck ID'],
      ['deck', 'Deck'],
      ['n', 'Successful evaluations'],
      ['investor_readiness', 'Investor readiness median [min-max]'],
      ['evidence_traction', 'Evidence & traction median [min-max]'],
      ['narrative_emotion', 'Narrative & emotion median [min-max]'],
      ['risk_execution', 'Risk & execution median [min-max]'],
      ['visual_deck_quality', 'Visual deck quality median [min-max]'],
      ['rubric_median_range', 'Range across rubric medians'],
      ['unique_rubric_medians', 'Unique rubric medians'],
      ['rubric_pairs_different', 'Rubric pairs with any difference'],
      ['rubric_pairs_10_plus', 'Rubric pairs separated by 10+'],
      ['rubric_pairs_20_plus', 'Rubric pairs separated by 20+'],
      ['low_middle_high', 'Low/middle/high rubric medians'],
      ['bands_used', 'Bands used'],
      ['median_evaluation_range', 'Median within-evaluation rubric range'],
      ['min_evaluation_range', 'Minimum within-evaluation rubric range'],
      ['max_evaluation_range', 'Maximum within-evaluation rubric range'],
    ]),
  ),
  fs.writeFile(
    path.join(OUTPUT_DIR, 'deck-rubric-detail.csv'),
    toCsv(rubricRows, [
      ['model', 'Model'],
      ['deck_id', 'Deck ID'],
      ['deck', 'Deck'],
      ['rubric_id', 'Rubric ID'],
      ['rubric', 'Rubric'],
      ['n', 'N'],
      ['median', 'Median'],
      ['min', 'Minimum'],
      ['max', 'Maximum'],
      ['range', 'Range'],
      ['sd', 'Population SD'],
      ['low_count', 'Scores below 50'],
      ['middle_count', 'Scores 50-64'],
      ['high_count', 'Scores 65+'],
    ]),
  ),
  fs.writeFile(
    path.join(OUTPUT_DIR, 'cross-model-rubric-gaps.csv'),
    toCsv(gapRows, [
      ['deck_id', 'Deck ID'],
      ['deck', 'Deck'],
      ['rubric_id', 'Rubric ID'],
      ['rubric', 'Rubric'],
      ['gpt_median', 'GPT Terra median'],
      ['gemini_median', 'Gemini median'],
      ['gemini_minus_gpt', 'Gemini minus GPT'],
      ['absolute_gap', 'Absolute gap'],
      ['higher_model', 'Higher model'],
      ['gpt_band', 'GPT band'],
      ['gemini_band', 'Gemini band'],
      ['band_disagreement', 'Band disagreement'],
    ]),
  ),
  fs.writeFile(
    path.join(OUTPUT_DIR, 'deck-gap-summary.csv'),
    toCsv(deckGapSummaryRows, [
      ['deck_id', 'Deck ID'],
      ['deck', 'Deck'],
      ['median_absolute_model_gap', 'Median absolute model gap'],
      ['largest_absolute_model_gap', 'Largest absolute model gap'],
      ['gemini_higher', 'Gemini higher rubrics'],
      ['gpt_higher', 'GPT higher rubrics'],
      ['ties', 'Tied rubrics'],
      ['rubric_band_disagreements', 'Rubric band disagreements'],
    ]),
  ),
  fs.writeFile(
    path.join(OUTPUT_DIR, 'rubric-gap-summary.csv'),
    toCsv(rubricGapSummaryRows, [
      ['rubric_id', 'Rubric ID'],
      ['rubric', 'Rubric'],
      ['median_absolute_model_gap', 'Median absolute model gap'],
      ['largest_absolute_model_gap', 'Largest absolute model gap'],
      ['gemini_higher', 'Gemini higher decks'],
      ['gpt_higher', 'GPT higher decks'],
      ['ties', 'Tied decks'],
      ['rubric_band_disagreements', 'Band disagreements'],
    ]),
  ),
  fs.writeFile(
    path.join(OUTPUT_DIR, 'model-summary.csv'),
    toCsv(modelSummaryRows, [
      ['model', 'Model'],
      ['successful_evaluations', 'Successful evaluations'],
      ['excluded_failed_attempts', 'Excluded failed attempts'],
      ['median_evaluation_range', 'Median within-evaluation rubric range'],
      ['min_evaluation_range', 'Minimum within-evaluation rubric range'],
      ['max_evaluation_range', 'Maximum within-evaluation rubric range'],
      ['compressed_under_10', 'Evaluations with range under 10'],
      ['moderate_10_to_19_9', 'Evaluations with range 10-19.9'],
      ['differentiated_20_plus', 'Evaluations with range 20+'],
    ]),
  ),
  fs.writeFile(
    path.join(OUTPUT_DIR, 'analysis.json'),
    `${JSON.stringify(
      {
        definitions: {
          central_score:
            'Median of the nine successful evaluations for a model/deck/rubric.',
          rubric_median_range:
            'Highest rubric median minus lowest rubric median for the same model and deck.',
          low_middle_high:
            'Count of the five rubric medians below 50, from 50 through 64, and 65 or above.',
          median_evaluation_range:
            'Median of the nine individual evaluation ranges; each range is that evaluation’s highest rubric score minus its lowest rubric score.',
        },
        model_summary: modelSummaryRows,
        cross_model_summary: crossModelSummary,
        deck_gap_summary: deckGapSummaryRows,
        rubric_gap_summary: rubricGapSummaryRows,
      },
      null,
      2,
    )}\n`,
  ),
])

console.log(
  JSON.stringify(
    {
      output_dir: OUTPUT_DIR,
      model_summary: modelSummaryRows,
      cross_model_summary: crossModelSummary,
      deck_gap_summary: deckGapSummaryRows,
      rubric_gap_summary: rubricGapSummaryRows,
    },
    null,
    2,
  ),
)
