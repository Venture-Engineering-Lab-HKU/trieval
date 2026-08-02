#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import OpenAI from 'openai'

import {
  CONFIGS,
  JUDGE_TYPES,
  RUBRICS,
  calculateCost,
  firstJsonObject,
  loadDecks,
  loadEnvFile,
} from './run-trieval-provider-pilot.mjs'

const CONFIG_ID = 'gpt-5.6-terra-medium'
const CONFIG = CONFIGS[CONFIG_ID]
const OUT_DIR = path.resolve('reports/trieval-experiment/rubric-independence/gpt-two-deck')
const RESULTS_PATH = path.join(OUT_DIR, 'results.jsonl')
const PLAN_PATH = path.join(OUT_DIR, 'plan.json')
const SUMMARY_PATH = path.join(OUT_DIR, 'summary.json')
const JOINT_RESULTS_PATH = path.resolve(
  'reports/trieval-experiment/full-baseline/openai/shared-7deck-baseline/results.jsonl',
)
const REPEATS = 3

function latestRows(rows) {
  const latest = new Map()
  for (const row of rows) latest.set(row.condition_id, row)
  return latest
}

async function readJsonl(filePath) {
  try {
    return (await fs.readFile(filePath, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

function buildSingleRubricPrompts(deck, rubric) {
  const judge = JUDGE_TYPES.expert
  const system = `You are an independent TriEval pitch-deck judge.
Use only the supplied linearized deck text. Do not use outside knowledge or infer missing facts.
Evaluate only the assigned rubric independently.
Return valid JSON matching the requested structure and no markdown.`
  const user = `Judge type: ${judge.label}
Profile: ${judge.profile}
Method: ${judge.method}

Persona control: demographically unspecified and balanced.

Target rubric:
- ${rubric.id} (${rubric.name}): ${rubric.purpose}

Scoring rules:
- Use these anchors consistently: 0-24 absent, 25-49 weak, 50-64 adequate, 65-79 strong, and 80-100 exceptional.
- Missing evidence must score below 50.
- Score and confidence are from 0 to 100.
- Evidence must identify one concrete deck statement or source-slide marker in at most 14 words.
- Rationale must explain the score in at most 14 words.
- Do not infer or average scores from any other rubric.

Required JSON shape:
{"score":0,"evidence":"brief deck evidence","rationale":"brief scoring reason","confidence":0}

Deck: ${deck.teamName}
Deck text:
${deck.text}`
  return { system, user }
}

async function callSingleRubric(prompts) {
  const client = new OpenAI({ apiKey: process.env[CONFIG.keyEnv] })
  const response = await client.responses.create({
    model: CONFIG.model,
    instructions: prompts.system,
    input: prompts.user,
    reasoning: { effort: CONFIG.reasoningEffort },
    max_output_tokens: 1_000,
    text: {
      verbosity: 'low',
      format: {
        type: 'json_schema',
        name: 'trieval_single_rubric_review',
        strict: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            score: { type: 'number' },
            evidence: { type: 'string' },
            rationale: { type: 'string' },
            confidence: { type: 'number' },
          },
          required: ['score', 'evidence', 'rationale', 'confidence'],
        },
      },
    },
  })
  const text = response.output_text?.trim() || ''
  const usage = response.usage || {}
  const outputTokens = Number(usage.output_tokens || Math.ceil(text.length / 4))
  const reasoningTokens = Number(usage.output_tokens_details?.reasoning_tokens || 0)
  return {
    text,
    usage: {
      input_tokens: Number(usage.input_tokens || 0),
      output_tokens: outputTokens,
      visible_output_tokens: Math.max(0, outputTokens - reasoningTokens),
      reasoning_tokens: reasoningTokens,
    },
    response_metadata: {
      status: response.status || null,
      incomplete_reason: response.incomplete_details?.reason || null,
    },
  }
}

function normalizeSingle(value) {
  const score = Number(value?.score)
  if (!Number.isFinite(score) || score < 0 || score > 100) throw new Error('Invalid rubric score')
  const confidence = Number(value?.confidence)
  return {
    score: Math.round(score * 10) / 10,
    evidence: String(value?.evidence || '').trim().slice(0, 240),
    rationale: String(value?.rationale || '').trim().slice(0, 240),
    confidence: Number.isFinite(confidence)
      ? Math.max(0, Math.min(100, Math.round(confidence * 10) / 10))
      : null,
  }
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

function summarize(rows, conditions, jointRows) {
  const latest = [...latestRows(rows).values()]
  const successful = latest.filter((row) => row.ok)
  const jointLatest = [...latestRows(jointRows).values()].filter((row) => row.ok)
  const comparisons = successful.map((row) => {
    const joint = jointLatest.find((candidate) =>
      candidate.config.deck_id === row.config.deck_id &&
      candidate.config.judge_type === 'expert' &&
      candidate.config.repeat === row.config.repeat
    )
    const jointScore = joint?.result?.rubrics?.[row.config.rubric_id]?.score
    return {
      deck_id: row.config.deck_id,
      rubric_id: row.config.rubric_id,
      repeat: row.config.repeat,
      separate_score: row.result.score,
      joint_score: Number.isFinite(Number(jointScore)) ? Number(jointScore) : null,
      delta: Number.isFinite(Number(jointScore)) ? row.result.score - Number(jointScore) : null,
    }
  })
  const validDeltas = comparisons.map((row) => row.delta).filter(Number.isFinite)
  const byRubric = Object.fromEntries(RUBRICS.map((rubric) => {
    const rubricRows = comparisons.filter((row) => row.rubric_id === rubric.id && Number.isFinite(row.delta))
    return [rubric.id, {
      comparison_count: rubricRows.length,
      mean_delta_separate_minus_joint: mean(rubricRows.map((row) => row.delta)),
      mean_absolute_delta: mean(rubricRows.map((row) => Math.abs(row.delta))),
      max_absolute_delta: rubricRows.length ? Math.max(...rubricRows.map((row) => Math.abs(row.delta))) : null,
    }]
  }))
  return {
    schema_version: 1,
    condition_count: conditions.length,
    successful_count: successful.length,
    failure_count: latest.filter((row) => !row.ok).length,
    total_attempts: rows.length,
    cost_usd: rows.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0),
    comparison_count: validDeltas.length,
    mean_delta_separate_minus_joint: mean(validDeltas),
    mean_absolute_delta: mean(validDeltas.map(Math.abs)),
    max_absolute_delta: validDeltas.length ? Math.max(...validDeltas.map(Math.abs)) : null,
    by_rubric: byRubric,
    comparisons,
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  await loadEnvFile(path.resolve('.env.local'))
  if (!process.env[CONFIG.keyEnv] && !dryRun) throw new Error(`Missing ${CONFIG.keyEnv}`)
  const decks = await loadDecks({
    manifest: path.resolve('reports/trieval-experiment/deck-manifest.json'),
    variants: path.resolve('reports/trieval-experiment/pdf-variants/variant-manifest.json'),
    maxDecks: 2,
  })
  const conditions = []
  for (const deck of decks) {
    for (const rubric of RUBRICS) {
      for (let repeat = 1; repeat <= REPEATS; repeat += 1) {
        conditions.push({
          id: `${CONFIG_ID}__${deck.id}__${rubric.id}__separate__repeat-${repeat}`,
          config_id: CONFIG_ID,
          provider: CONFIG.provider,
          model: CONFIG.model,
          reasoning_effort: CONFIG.reasoningEffort,
          deck_id: deck.id,
          team_name: deck.teamName,
          representation: 'text_linear',
          judge_type: 'expert',
          prompt_variant: 'p2_anchored',
          persona_variant: 'neutral',
          rubric_id: rubric.id,
          rubric_mode: 'separate',
          repeat,
        })
      }
    }
  }

  await fs.mkdir(OUT_DIR, { recursive: true })
  await fs.writeFile(PLAN_PATH, `${JSON.stringify({
    schema_version: 1,
    model: CONFIG.model,
    deck_count: decks.length,
    rubric_count: RUBRICS.length,
    repeats: REPEATS,
    separate_condition_count: conditions.length,
    joint_reference_results: JOINT_RESULTS_PATH,
    comparison: 'Each independent single-rubric score is paired with the matching joint baseline cell.',
    conditions,
  }, null, 2)}\n`)
  console.log(`Prepared ${conditions.length} separate-rubric conditions in ${PLAN_PATH}`)
  if (dryRun) return

  const rows = await readJsonl(RESULTS_PATH)
  const completed = new Set([...latestRows(rows).values()].filter((row) => row.ok).map((row) => row.condition_id))
  for (const condition of conditions) {
    if (completed.has(condition.id)) {
      console.log(`skip ${condition.id}`)
      continue
    }
    const deck = decks.find((item) => item.id === condition.deck_id)
    const rubric = RUBRICS.find((item) => item.id === condition.rubric_id)
    const prompts = buildSingleRubricPrompts(deck, rubric)
    const startedAt = Date.now()
    let providerResponse
    let costUsd = 0
    let row
    try {
      providerResponse = await callSingleRubric(prompts)
      costUsd = calculateCost(CONFIG, providerResponse.usage)
      const result = normalizeSingle(firstJsonObject(providerResponse.text))
      row = {
        condition_id: condition.id,
        completed_at: new Date().toISOString(),
        elapsed_ms: Date.now() - startedAt,
        config: condition,
        ok: true,
        usage: providerResponse.usage,
        cost_usd: Math.round(costUsd * 1_000_000) / 1_000_000,
        response_metadata: providerResponse.response_metadata,
        result,
      }
      console.log(`ok ${condition.id}: score=${result.score} cost=$${costUsd.toFixed(4)}`)
    } catch (error) {
      row = {
        condition_id: condition.id,
        completed_at: new Date().toISOString(),
        elapsed_ms: Date.now() - startedAt,
        config: condition,
        ok: false,
        usage: providerResponse?.usage,
        cost_usd: providerResponse ? Math.round(costUsd * 1_000_000) / 1_000_000 : undefined,
        response_metadata: providerResponse?.response_metadata || null,
        raw_output: providerResponse?.text?.slice(0, 3_000),
        error: error instanceof Error ? error.message : String(error),
      }
      console.log(`error ${condition.id}: ${row.error}`)
    }
    await fs.appendFile(RESULTS_PATH, `${JSON.stringify(row)}\n`)
    rows.push(row)
  }

  const jointRows = await readJsonl(JOINT_RESULTS_PATH)
  const summary = summarize(rows, conditions, jointRows)
  await fs.writeFile(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`)
  console.log(`Summary: ${SUMMARY_PATH}`)
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
