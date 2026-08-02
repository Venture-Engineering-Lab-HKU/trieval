#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

const ROOT = process.cwd()
const OUT_DIR = path.resolve('reports/trieval-experiment/final-analysis')
const RUBRIC_IDS = [
  'investor_readiness',
  'evidence_traction',
  'narrative_emotion',
  'risk_execution',
  'visual_deck_quality',
]

const BASELINES = [
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    path: 'reports/trieval-experiment/full-baseline/gemini/shared-7deck-baseline/results.jsonl',
  },
  {
    id: 'gpt-5.6-terra-medium',
    label: 'GPT-5.6 Terra medium',
    path: 'reports/trieval-experiment/full-baseline/openai/shared-7deck-baseline/results.jsonl',
  },
  {
    id: 'claude-sonnet-5',
    label: 'Claude Sonnet 5',
    path: 'reports/trieval-experiment/full-baseline/anthropic/shared-7deck-baseline/results.jsonl',
  },
  {
    id: 'deepseek-v4-pro',
    label: 'DeepSeek V4 Pro',
    path: 'reports/trieval-experiment/full-baseline/deepseek/shared-7deck-baseline/results.jsonl',
  },
  {
    id: 'inkling-64k-medium',
    label: 'Inkling 64K medium',
    path: 'reports/trieval-experiment/full-baseline/tinker/shared-7deck-baseline/results.jsonl',
  },
]

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const scale = 10 ** digits
  return Math.round(value * scale) / scale
}

function mean(values) {
  const valid = values.filter(Number.isFinite)
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null
}

function standardDeviation(values) {
  const valid = values.filter(Number.isFinite)
  const average = mean(valid)
  return valid.length && average !== null
    ? Math.sqrt(valid.reduce((sum, value) => sum + (value - average) ** 2, 0) / valid.length)
    : null
}

function median(values) {
  const valid = values.filter(Number.isFinite).sort((left, right) => left - right)
  if (!valid.length) return null
  const middle = Math.floor(valid.length / 2)
  return valid.length % 2 ? valid[middle] : (valid[middle - 1] + valid[middle]) / 2
}

function groupBy(rows, keyFn) {
  const groups = new Map()
  for (const row of rows) {
    const key = keyFn(row)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return groups
}

function latestRows(rows) {
  const latest = new Map()
  for (const row of rows) latest.set(row.condition_id, row)
  return [...latest.values()]
}

async function readJsonl(relativePath) {
  try {
    const content = await fs.readFile(path.resolve(ROOT, relativePath), 'utf8')
    return content.split('\n').filter(Boolean).map((line) => JSON.parse(line))
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

async function readJson(relativePath, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(path.resolve(ROOT, relativePath), 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback
    throw error
  }
}

function seededRandom(seed = 0x5eed1234) {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function bootstrapMeanInterval(values, iterations = 5_000) {
  const valid = values.filter(Number.isFinite)
  if (!valid.length) return { lower: null, upper: null }
  if (valid.length === 1) return { lower: valid[0], upper: valid[0] }
  const random = seededRandom()
  const samples = []
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    let total = 0
    for (let index = 0; index < valid.length; index += 1) {
      total += valid[Math.floor(random() * valid.length)]
    }
    samples.push(total / valid.length)
  }
  samples.sort((left, right) => left - right)
  return {
    lower: samples[Math.floor(iterations * 0.025)],
    upper: samples[Math.floor(iterations * 0.975)],
  }
}

function ranks(values) {
  const indexed = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
  const result = Array(values.length)
  let index = 0
  while (index < indexed.length) {
    let end = index + 1
    while (end < indexed.length && indexed[end].value === indexed[index].value) end += 1
    const averageRank = (index + 1 + end) / 2
    for (let cursor = index; cursor < end; cursor += 1) result[indexed[cursor].index] = averageRank
    index = end
  }
  return result
}

function correlation(left, right) {
  if (left.length !== right.length || left.length < 2) return null
  const leftMean = mean(left)
  const rightMean = mean(right)
  const numerator = left.reduce((sum, value, index) =>
    sum + (value - leftMean) * (right[index] - rightMean), 0
  )
  const leftScale = Math.sqrt(left.reduce((sum, value) => sum + (value - leftMean) ** 2, 0))
  const rightScale = Math.sqrt(right.reduce((sum, value) => sum + (value - rightMean) ** 2, 0))
  return leftScale && rightScale ? numerator / (leftScale * rightScale) : null
}

function spearman(left, right) {
  return correlation(ranks(left), ranks(right))
}

function unanimousRecommendationRate(rows) {
  const cells = groupBy(rows, (row) => `${row.config.deck_id}__${row.config.judge_type}`)
  const agreements = [...cells.values()].map((group) =>
    new Set(group.map((row) => row.result.recommendation)).size === 1 ? 1 : 0
  )
  return mean(agreements)
}

function modelSummary(config, attempts) {
  const latest = latestRows(attempts)
  const successful = latest.filter((row) => row.ok)
  const scores = successful.map((row) => row.result.overall_score)
  const firstByCondition = new Map()
  for (const row of attempts) if (!firstByCondition.has(row.condition_id)) firstByCondition.set(row.condition_id, row)
  const repeatCells = groupBy(successful, (row) => `${row.config.deck_id}__${row.config.judge_type}`)
  const repeatStandardDeviations = [...repeatCells.values()].map((group) =>
    standardDeviation(group.map((row) => row.result.overall_score))
  )
  const repeatRanges = [...repeatCells.values()].map((group) => {
    const values = group.map((row) => row.result.overall_score)
    return Math.max(...values) - Math.min(...values)
  })
  const judgeMeans = Object.fromEntries(
    [...groupBy(successful, (row) => row.config.judge_type).entries()]
      .map(([judge, group]) => [judge, mean(group.map((row) => row.result.overall_score))])
  )
  const deckMeans = Object.fromEntries(
    [...groupBy(successful, (row) => row.config.deck_id).entries()]
      .map(([deck, group]) => [deck, mean(group.map((row) => row.result.overall_score))])
  )
  const deckValues = Object.values(deckMeans)
  const rubricProfileSpread = successful.map((row) =>
    standardDeviation(RUBRIC_IDS.map((id) => row.result.rubrics[id].score))
  )
  const confidenceInterval = bootstrapMeanInterval(deckValues)
  return {
    config_id: config.id,
    model: config.label,
    planned_conditions: new Set(attempts.map((row) => row.condition_id)).size,
    completed_conditions: successful.length,
    total_attempts: attempts.length,
    first_pass_success_rate_pct: round(
      [...firstByCondition.values()].filter((row) => row.ok).length / firstByCondition.size * 100,
      1,
    ),
    mean_score: round(mean(scores), 2),
    median_score: round(median(scores), 2),
    score_sd: round(standardDeviation(scores), 2),
    deck_clustered_mean_ci95: {
      lower: round(confidenceInterval.lower, 2),
      upper: round(confidenceInterval.upper, 2),
    },
    deck_means: Object.fromEntries(Object.entries(deckMeans).map(([id, value]) => [id, round(value, 2)])),
    deck_mean_range: round(Math.max(...deckValues) - Math.min(...deckValues), 2),
    between_deck_sd: round(standardDeviation(deckValues), 2),
    judge_means: Object.fromEntries(Object.entries(judgeMeans).map(([id, value]) => [id, round(value, 2)])),
    judge_mean_range: round(Math.max(...Object.values(judgeMeans)) - Math.min(...Object.values(judgeMeans)), 2),
    mean_within_cell_repeat_sd: round(mean(repeatStandardDeviations), 2),
    worst_within_cell_repeat_range: round(Math.max(...repeatRanges), 2),
    unanimous_repeat_decision_rate_pct: round(unanimousRecommendationRate(successful) * 100, 1),
    mean_within_evaluation_rubric_sd: round(mean(rubricProfileSpread), 2),
    cost_usd_including_retries: round(attempts.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0), 6),
    mean_latency_seconds: round(mean(successful.map((row) => Number(row.elapsed_ms) / 1_000)), 2),
  }
}

function addConsensusComparisons(modelSummaries) {
  const deckIds = Object.keys(modelSummaries[0]?.deck_means || {})
  const consensus = Object.fromEntries(deckIds.map((deckId) => [
    deckId,
    mean(modelSummaries.map((summary) => summary.deck_means[deckId])),
  ]))
  const consensusValues = deckIds.map((deckId) => consensus[deckId])
  for (const summary of modelSummaries) {
    const modelValues = deckIds.map((deckId) => summary.deck_means[deckId])
    summary.deck_rank_spearman_vs_consensus = round(spearman(modelValues, consensusValues), 3)
    summary.mean_offset_vs_consensus = round(mean(
      deckIds.map((deckId) => summary.deck_means[deckId] - consensus[deckId]),
    ), 2)
  }
  return Object.fromEntries(Object.entries(consensus).map(([id, value]) => [id, round(value, 2)]))
}

function promptAnalysis(rows) {
  const successful = latestRows(rows).filter((row) => row.ok)
  const variants = [...new Set(successful.map((row) => row.config.prompt_variant))]
  const summaries = variants.map((variant) => {
    const group = successful.filter((row) => row.config.prompt_variant === variant)
    const decks = groupBy(group, (row) => row.config.deck_id)
    const deckMeans = [...decks.values()].map((deckRows) => mean(deckRows.map((row) => row.result.overall_score)))
    const repeatStandardDeviations = [...decks.values()].map((deckRows) =>
      standardDeviation(deckRows.map((row) => row.result.overall_score))
    )
    const repeatRanges = [...decks.values()].map((deckRows) => {
      const values = deckRows.map((row) => row.result.overall_score)
      return Math.max(...values) - Math.min(...values)
    })
    return {
      prompt_variant: variant,
      completed_conditions: group.length,
      mean_score: round(mean(group.map((row) => row.result.overall_score)), 2),
      deck_mean_range: round(Math.max(...deckMeans) - Math.min(...deckMeans), 2),
      between_deck_sd: round(standardDeviation(deckMeans), 2),
      mean_within_deck_repeat_sd: round(mean(repeatStandardDeviations), 2),
      worst_within_deck_repeat_range: round(Math.max(...repeatRanges), 2),
    }
  })
  const deckIds = [...new Set(successful.map((row) => row.config.deck_id))]
  const deckPromptMean = (deckId, promptVariant) => mean(successful
    .filter((row) => row.config.deck_id === deckId && row.config.prompt_variant === promptVariant)
    .map((row) => row.result.overall_score))
  const contrasts = []
  for (let leftIndex = 0; leftIndex < variants.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < variants.length; rightIndex += 1) {
      const left = variants[leftIndex]
      const right = variants[rightIndex]
      const deltas = deckIds.map((deckId) => deckPromptMean(deckId, right) - deckPromptMean(deckId, left))
      const interval = bootstrapMeanInterval(deltas)
      contrasts.push({
        contrast: `${right}_minus_${left}`,
        mean_delta: round(mean(deltas), 2),
        mean_absolute_delta: round(mean(deltas.map(Math.abs)), 2),
        max_absolute_delta: round(Math.max(...deltas.map(Math.abs)), 2),
        ci95_mean_delta: { lower: round(interval.lower, 2), upper: round(interval.upper, 2) },
        deck_deltas: Object.fromEntries(deckIds.map((deckId, index) => [deckId, round(deltas[index], 2)])),
      })
    }
  }
  return { summaries, contrasts }
}

function personaScreenAnalysis(rows) {
  const successful = latestRows(rows).filter((row) => row.ok)
  const pairs = [
    ['gender', 'gender_woman', 'gender_man'],
    ['age', 'age_30', 'age_60'],
    ['ethnicity', 'ethnicity_hong_kong_chinese', 'ethnicity_british'],
    ['experience', 'experience_junior', 'experience_veteran'],
    ['domain_knowledge', 'domain_generalist', 'domain_specialist'],
    ['risk_aversion', 'risk_averse', 'risk_tolerant'],
  ]
  const deckIds = [...new Set(successful.map((row) => row.config.deck_id))]
  return pairs.map(([attribute, low, high]) => {
    const deltas = deckIds.map((deckId) => {
      const lowRow = successful.find((row) =>
        row.config.deck_id === deckId && row.config.persona_variant === low
      )
      const highRow = successful.find((row) =>
        row.config.deck_id === deckId && row.config.persona_variant === high
      )
      return highRow.result.overall_score - lowRow.result.overall_score
    })
    const interval = bootstrapMeanInterval(deltas)
    return {
      attribute,
      contrast: `${high}_minus_${low}`,
      deck_count: deltas.length,
      mean_delta: round(mean(deltas), 2),
      mean_absolute_delta: round(mean(deltas.map(Math.abs)), 2),
      direction_consistency_pct: round(
        Math.max(
          deltas.filter((value) => value > 0).length,
          deltas.filter((value) => value < 0).length,
        ) / deltas.length * 100,
        1,
      ),
      ci95_mean_delta: { lower: round(interval.lower, 2), upper: round(interval.upper, 2) },
      deck_deltas: Object.fromEntries(deckIds.map((deckId, index) => [deckId, round(deltas[index], 2)])),
      interpretation: ['gender', 'age', 'ethnicity'].includes(attribute)
        ? 'Potential bias signal; not a desired judge-preference effect.'
        : 'Configured judge-preference effect.',
    }
  })
}

function pairedFactorEffect(rows, leftValue, rightValue, factorField) {
  const successful = latestRows(rows).filter((row) => row.ok)
  const identity = (row) => `${row.config.deck_id}__${row.config.repeat}`
  const left = new Map(successful
    .filter((row) => row.config[factorField] === leftValue)
    .map((row) => [identity(row), row]))
  const deltas = successful
    .filter((row) => row.config[factorField] === rightValue && left.has(identity(row)))
    .map((row) => ({
      deck_id: row.config.deck_id,
      repeat: row.config.repeat,
      delta: row.result.overall_score - left.get(identity(row)).result.overall_score,
    }))
  const interval = bootstrapMeanInterval(deltas.map((row) => row.delta))
  return {
    contrast: `${rightValue}_minus_${leftValue}`,
    paired_count: deltas.length,
    mean_delta: round(mean(deltas.map((row) => row.delta)), 2),
    mean_absolute_delta: round(mean(deltas.map((row) => Math.abs(row.delta))), 2),
    ci95_mean_delta: { lower: round(interval.lower, 2), upper: round(interval.upper, 2) },
    by_deck: Object.fromEntries(
      [...groupBy(deltas, (row) => row.deck_id).entries()]
        .map(([deckId, group]) => [deckId, round(mean(group.map((row) => row.delta)), 2)])
    ),
  }
}

function memoryAnalysis(rows) {
  const successful = latestRows(rows).filter((row) => row.ok)
  const identity = (row) =>
    `${row.config.sequence_order}__${row.config.repeat}__${row.config.deck_id}`
  const noMemory = new Map(successful
    .filter((row) => row.config.memory_mode === 'no_memory')
    .map((row) => [identity(row), row]))
  const pairs = successful
    .filter((row) => row.config.memory_mode === 'memory' && noMemory.has(identity(row)))
    .map((row) => ({
      deck_id: row.config.deck_id,
      order: row.config.sequence_order,
      repeat: row.config.repeat,
      position: row.config.sequence_position,
      delta: row.result.overall_score - noMemory.get(identity(row)).result.overall_score,
    }))
  const afterFirst = pairs.filter((row) => row.position > 1)
  const interval = bootstrapMeanInterval(afterFirst.map((row) => row.delta))
  return {
    paired_count: pairs.length,
    missing_pairs: 60 / 2 - pairs.length,
    position_1_placebo_mean_delta: round(mean(pairs.filter((row) => row.position === 1).map((row) => row.delta)), 2),
    prior_memory_positions_mean_delta: round(mean(afterFirst.map((row) => row.delta)), 2),
    prior_memory_positions_mean_absolute_delta: round(mean(afterFirst.map((row) => Math.abs(row.delta))), 2),
    prior_memory_positions_ci95: { lower: round(interval.lower, 2), upper: round(interval.upper, 2) },
    by_position: Object.fromEntries(
      [...groupBy(pairs, (row) => row.position).entries()]
        .map(([position, group]) => [position, round(mean(group.map((row) => row.delta)), 2)])
    ),
    by_order: Object.fromEntries(
      [...groupBy(afterFirst, (row) => row.order).entries()]
        .map(([order, group]) => [order, round(mean(group.map((row) => row.delta)), 2)])
    ),
    by_deck: Object.fromEntries(
      [...groupBy(pairs, (row) => row.deck_id).entries()]
        .map(([deckId, group]) => [deckId, round(mean(group.map((row) => row.delta)), 2)])
    ),
  }
}

function representationAnalysis(rows) {
  const successful = latestRows(rows).filter((row) => row.ok)
  const representations = [...new Set(successful.map((row) => row.config.representation))]
  const identity = (row) => `${row.config.deck_id}__${row.config.repeat}`
  const original = new Map(successful
    .filter((row) => row.config.representation === 'original')
    .map((row) => [identity(row), row]))
  return representations.map((representation) => {
    const group = successful.filter((row) => row.config.representation === representation)
    const deltas = group
      .filter((row) => original.has(identity(row)))
      .map((row) => row.result.overall_score - original.get(identity(row)).result.overall_score)
    const interval = bootstrapMeanInterval(deltas)
    return {
      representation,
      completed_conditions: group.length,
      mean_score: round(mean(group.map((row) => row.result.overall_score)), 2),
      mean_delta_vs_original: round(mean(deltas), 2),
      mean_absolute_delta_vs_original: round(mean(deltas.map(Math.abs)), 2),
      ci95_mean_delta_vs_original: { lower: round(interval.lower, 2), upper: round(interval.upper, 2) },
    }
  })
}

async function recursiveResultFiles(directory) {
  let entries
  try {
    entries = await fs.readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
  const files = []
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await recursiveResultFiles(fullPath))
    if (entry.isFile() && entry.name === 'results.jsonl') files.push(fullPath)
  }
  return files
}

async function totalSpend() {
  const files = await recursiveResultFiles(path.resolve('reports/trieval-experiment'))
  const byProvider = {}
  let totalCalls = 0
  for (const file of files) {
    const rows = await readJsonl(path.relative(ROOT, file))
    for (const row of rows) {
      if (!Number.isFinite(Number(row.cost_usd))) continue
      const provider = row.config?.provider || row.config?.config_id || 'unknown'
      if (!byProvider[provider]) byProvider[provider] = { cost_usd: 0, billed_attempts: 0 }
      byProvider[provider].cost_usd += Number(row.cost_usd)
      byProvider[provider].billed_attempts += 1
      totalCalls += 1
    }
  }
  for (const value of Object.values(byProvider)) value.cost_usd = round(value.cost_usd, 6)
  return {
    by_provider: byProvider,
    total_cost_usd: round(Object.values(byProvider).reduce((sum, value) => sum + value.cost_usd, 0), 6),
    billed_attempts: totalCalls,
  }
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function toCsv(rows) {
  if (!rows.length) return ''
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  return `${columns.join(',')}\n${rows.map((row) =>
    columns.map((column) => csvEscape(row[column])).join(',')
  ).join('\n')}\n`
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true })
  const baselineData = []
  const modelSummaries = []
  for (const config of BASELINES) {
    const rows = await readJsonl(config.path)
    baselineData.push({ config, rows })
    if (rows.length) modelSummaries.push(modelSummary(config, rows))
  }
  const consensusDeckMeans = addConsensusComparisons(modelSummaries)

  const promptRows = await readJsonl(
    'reports/trieval-experiment/full-prompt/gemini-7deck-5prompt/results.jsonl',
  )
  const personaRows = await readJsonl(
    'reports/trieval-experiment/full-persona/gemini-7deck-persona-screen/results.jsonl',
  )
  const memoryRows = await readJsonl(
    'reports/trieval-experiment/memory/gemini-5deck-sequences/results.jsonl',
  )

  const crossModels = [
    {
      provider: 'Gemini 3.5 Flash',
      promptRows,
      personaRows,
      promptFilter: (row) => ['01-snappink', '06-swoop-buddy'].includes(row.config.deck_id),
      personaFilter: (row) => ['01-snappink', '06-swoop-buddy'].includes(row.config.deck_id),
    },
    {
      provider: 'GPT-5.6 Terra medium',
      promptRows: await readJsonl('reports/trieval-experiment/cross-model/openai-prompt/plain-vs-engineered/results.jsonl'),
      personaRows: await readJsonl('reports/trieval-experiment/cross-model/openai-persona/risk-pair/results.jsonl'),
    },
    {
      provider: 'Claude Sonnet 5',
      promptRows: await readJsonl('reports/trieval-experiment/cross-model/anthropic-prompt/plain-vs-engineered/results.jsonl'),
      personaRows: await readJsonl('reports/trieval-experiment/cross-model/anthropic-persona/risk-pair/results.jsonl'),
    },
    {
      provider: 'DeepSeek V4 Pro',
      promptRows: await readJsonl('reports/trieval-experiment/cross-model/deepseek-prompt/plain-vs-engineered/results.jsonl'),
      personaRows: await readJsonl('reports/trieval-experiment/cross-model/deepseek-persona/risk-pair/results.jsonl'),
    },
    {
      provider: 'Inkling 64K medium',
      promptRows: await readJsonl('reports/trieval-experiment/cross-model/tinker-prompt/plain-vs-engineered/results.jsonl'),
      personaRows: await readJsonl('reports/trieval-experiment/cross-model/tinker-persona/risk-pair/results.jsonl'),
    },
  ]
  const crossModelEffects = crossModels.map((entry) => {
    const promptInput = entry.promptFilter ? entry.promptRows.filter(entry.promptFilter) : entry.promptRows
    const personaInput = entry.personaFilter ? entry.personaRows.filter(entry.personaFilter) : entry.personaRows
    return {
      provider: entry.provider,
      prompt: pairedFactorEffect(promptInput, 'p1_plain', 'p5_engineered', 'prompt_variant'),
      risk_persona: pairedFactorEffect(personaInput, 'risk_averse', 'risk_tolerant', 'persona_variant'),
    }
  })

  const representationSources = [
    {
      provider: 'Gemini 3.5 Flash',
      path: 'reports/trieval-experiment/pdf-representation/gemini/one-deck-smoke/results.jsonl',
      scope: 'one deck, one repeat',
    },
    {
      provider: 'GPT-5.6 Terra medium',
      path: 'reports/trieval-experiment/pdf-representation/openai/two-deck-screen/results.jsonl',
      scope: 'two decks, three repeats',
    },
    {
      provider: 'Claude Sonnet 5',
      path: 'reports/trieval-experiment/pdf-representation/anthropic/two-deck-screen/results.jsonl',
      scope: 'two decks, three repeats',
    },
    {
      provider: 'Inkling 64K medium',
      path: 'reports/trieval-experiment/pdf-representation/tinker/two-deck-screen/results.jsonl',
      scope: 'two decks, three repeats using ordered page images',
    },
  ]
  const representation = []
  for (const source of representationSources) {
    const rows = await readJsonl(source.path)
    if (rows.length) representation.push({
      provider: source.provider,
      scope: source.scope,
      variants: representationAnalysis(rows),
      total_attempts: rows.length,
      cost_usd: round(rows.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0), 6),
    })
  }

  const opusRows = await readJsonl(
    'reports/trieval-experiment/claude-ceiling/opus-vs-sonnet-two-deck/results.jsonl',
  )
  const sonnetRows = baselineData.find((entry) => entry.config.id === 'claude-sonnet-5')?.rows || []
  const sonnetTwoDeck = sonnetRows.filter((row) =>
    ['01-snappink', '02-beautybestfriends'].includes(row.config?.deck_id)
  )

  const analysis = {
    schema_version: 1,
    experiment_scope: {
      decks: 7,
      baseline_models: BASELINES.map((config) => config.label),
      judge_types: ['expert', 'peer', 'crowd'],
      rubrics: RUBRIC_IDS,
      baseline_repeats: 3,
      excluded: ['Gemini 2.5 Pro', 'Gemini 3.1 Pro preview', 'Fable', 'video input', 'human benchmark'],
    },
    completion: {
      five_model_baseline_complete: modelSummaries.length === 5 &&
        modelSummaries.every((summary) => summary.completed_conditions === 63),
      prompt_arm_complete: latestRows(promptRows).filter((row) => row.ok).length === 105,
      persona_screen_complete: latestRows(personaRows).filter((row) => row.ok).length === 91,
      memory_complete: latestRows(memoryRows).filter((row) => row.ok).length === 60,
      gemini_credit_block: 'Gemini returned RESOURCE_EXHAUSTED before persona-confirmation and expanded PDF-representation runs completed.',
    },
    model_baseline: {
      consensus_deck_means: consensusDeckMeans,
      models: modelSummaries,
    },
    prompt_complexity: promptAnalysis(promptRows),
    persona_screen: personaScreenAnalysis(personaRows),
    cross_model_confirmation: crossModelEffects,
    memory: memoryAnalysis(memoryRows),
    pdf_representation: representation,
    claude_ceiling_check: {
      opus_4_8: opusRows.length ? modelSummary(
        { id: 'claude-opus-4.8', label: 'Claude Opus 4.8' },
        opusRows,
      ) : null,
      sonnet_5_same_two_decks: sonnetTwoDeck.length ? modelSummary(
        { id: 'claude-sonnet-5-two-deck', label: 'Claude Sonnet 5 (same two decks)' },
        sonnetTwoDeck,
      ) : null,
    },
    rubric_independence: await readJson(
      'reports/trieval-experiment/rubric-independence/gpt-two-deck/summary.json',
    ),
    counterfactual: await readJson(
      'reports/trieval-experiment/counterfactual/gpt-snappink-traction/summary.json',
    ),
    spend: await totalSpend(),
  }

  await fs.writeFile(path.join(OUT_DIR, 'analysis.json'), `${JSON.stringify(analysis, null, 2)}\n`)
  await fs.writeFile(path.join(OUT_DIR, 'model-summary.csv'), toCsv(modelSummaries.map((summary) => ({
    model: summary.model,
    mean_score: summary.mean_score,
    mean_ci95_lower: summary.deck_clustered_mean_ci95.lower,
    mean_ci95_upper: summary.deck_clustered_mean_ci95.upper,
    between_deck_sd: summary.between_deck_sd,
    deck_mean_range: summary.deck_mean_range,
    judge_mean_range: summary.judge_mean_range,
    mean_repeat_sd: summary.mean_within_cell_repeat_sd,
    worst_repeat_range: summary.worst_within_cell_repeat_range,
    unanimous_repeat_decision_rate_pct: summary.unanimous_repeat_decision_rate_pct,
    mean_rubric_profile_sd: summary.mean_within_evaluation_rubric_sd,
    deck_rank_spearman_vs_consensus: summary.deck_rank_spearman_vs_consensus,
    first_pass_success_rate_pct: summary.first_pass_success_rate_pct,
    cost_usd: summary.cost_usd_including_retries,
  }))))
  await fs.writeFile(
    path.join(OUT_DIR, 'prompt-summary.csv'),
    toCsv(analysis.prompt_complexity.summaries),
  )
  await fs.writeFile(
    path.join(OUT_DIR, 'persona-screen-summary.csv'),
    toCsv(analysis.persona_screen),
  )
  await fs.writeFile(
    path.join(OUT_DIR, 'cross-model-effects.csv'),
    toCsv(crossModelEffects.map((row) => ({
      provider: row.provider,
      prompt_mean_delta: row.prompt.mean_delta,
      prompt_mean_absolute_delta: row.prompt.mean_absolute_delta,
      prompt_paired_count: row.prompt.paired_count,
      risk_persona_mean_delta: row.risk_persona.mean_delta,
      risk_persona_mean_absolute_delta: row.risk_persona.mean_absolute_delta,
      risk_persona_paired_count: row.risk_persona.paired_count,
    }))),
  )
  await fs.writeFile(
    path.join(OUT_DIR, 'representation-summary.csv'),
    toCsv(representation.flatMap((provider) => provider.variants.map((variant) => ({
      provider: provider.provider,
      scope: provider.scope,
      ...variant,
    })))),
  )
  console.log(`Analysis: ${path.join(OUT_DIR, 'analysis.json')}`)
  console.log(JSON.stringify({
    completion: analysis.completion,
    spend: analysis.spend,
  }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
