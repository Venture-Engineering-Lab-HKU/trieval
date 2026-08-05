#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

import {
  CONFIGS,
  JUDGE_TYPES,
  RUBRICS,
  buildPrompts,
  calculateCost,
  callProvider,
  firstJsonObject,
  loadDecks,
  loadEnvFile,
  normalizeResult,
} from './run-trieval-provider-pilot.mjs'

const CONFIG_ID = 'gpt-5.6-terra-medium'
const CONFIG = CONFIGS[CONFIG_ID]
const OUT_DIR = path.resolve('reports/trieval-experiment/counterfactual/gpt-snappink-traction')
const RESULTS_PATH = path.join(OUT_DIR, 'results.jsonl')
const PLAN_PATH = path.join(OUT_DIR, 'plan.json')
const SUMMARY_PATH = path.join(OUT_DIR, 'summary.json')
const REPEATS = 3
const TRACTION_CLAIM = 'achieved 100,000 downloads, 1,200 transaction/month, 12,000-15,000 active user'

function latestRows(rows) {
  const latest = new Map()
  for (const row of rows) latest.set(row.condition_id, row)
  return latest
}

async function readRows() {
  try {
    return (await fs.readFile(RESULTS_PATH, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

function summarize(rows, conditions) {
  const latest = [...latestRows(rows).values()]
  const successful = latest.filter((row) => row.ok)
  const byVariant = {}
  for (const variant of [...new Set(conditions.map((condition) => condition.counterfactual_variant))]) {
    const group = successful.filter((row) => row.config.counterfactual_variant === variant)
    byVariant[variant] = {
      completed_conditions: group.length,
      mean_overall_score: mean(group.map((row) => row.result.overall_score)),
      rubric_means: Object.fromEntries(RUBRICS.map((rubric) => [
        rubric.id,
        mean(group.map((row) => row.result.rubrics[rubric.id].score)),
      ])),
    }
  }
  const baseline = byVariant.baseline
  for (const [variant, summary] of Object.entries(byVariant)) {
    summary.overall_delta_vs_baseline = baseline && summary.mean_overall_score !== null
      ? summary.mean_overall_score - baseline.mean_overall_score
      : null
    summary.rubric_deltas_vs_baseline = Object.fromEntries(RUBRICS.map((rubric) => [
      rubric.id,
      baseline && summary.rubric_means[rubric.id] !== null
        ? summary.rubric_means[rubric.id] - baseline.rubric_means[rubric.id]
        : null,
    ]))
  }
  return {
    schema_version: 1,
    condition_count: conditions.length,
    successful_count: successful.length,
    failure_count: latest.filter((row) => !row.ok).length,
    total_attempts: rows.length,
    cost_usd: rows.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0),
    by_variant: byVariant,
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  await loadEnvFile(path.resolve('.env.local'))
  if (!process.env[CONFIG.keyEnv] && !dryRun) throw new Error(`Missing ${CONFIG.keyEnv}`)
  const [deck] = await loadDecks({
    manifest: path.resolve('reports/trieval-experiment/deck-manifest.json'),
    variants: path.resolve('reports/trieval-experiment/pdf-variants/variant-manifest.json'),
    deckIds: ['01-snappink'],
    maxDecks: 7,
  })
  if (!deck?.text.includes(TRACTION_CLAIM)) {
    throw new Error('The expected SnapPink traction claim was not found; counterfactual not created.')
  }

  const variants = {
    baseline: deck.text,
    traction_removed: deck.text.replace(
      TRACTION_CLAIM,
      '[Verified traction metrics removed for controlled counterfactual]',
    ),
    traction_reduced_90pct: deck.text.replace(
      TRACTION_CLAIM,
      'achieved 10,000 downloads, 120 transaction/month, 1,200-1,500 active users',
    ),
  }
  const conditions = []
  for (const variant of Object.keys(variants)) {
    for (let repeat = 1; repeat <= REPEATS; repeat += 1) {
      conditions.push({
        id: `${CONFIG_ID}__01-snappink__${variant}__repeat-${repeat}`,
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
        counterfactual_variant: variant,
        repeat,
      })
    }
  }

  await fs.mkdir(OUT_DIR, { recursive: true })
  await fs.writeFile(PLAN_PATH, `${JSON.stringify({
    schema_version: 1,
    model: CONFIG.model,
    judge_type: 'expert',
    prompt_variant: 'p2_anchored',
    persona_variant: 'neutral',
    representation: 'text_linear',
    source_deck_id: deck.id,
    intervention: {
      target: 'reported traction claim',
      baseline_claim: TRACTION_CLAIM,
      removal: 'Claim replaced by an explicit removal marker.',
      alteration: 'Downloads, monthly transactions, and active users reduced by 90%.',
    },
    repeats: REPEATS,
    condition_count: conditions.length,
    conditions,
  }, null, 2)}\n`)
  console.log(`Prepared ${conditions.length} counterfactual conditions in ${PLAN_PATH}`)
  if (dryRun) return

  const rows = await readRows()
  const completed = new Set([...latestRows(rows).values()].filter((row) => row.ok).map((row) => row.condition_id))
  for (const condition of conditions) {
    if (completed.has(condition.id)) {
      console.log(`skip ${condition.id}`)
      continue
    }
    const prompts = buildPrompts(
      { ...deck, text: variants[condition.counterfactual_variant] },
      JUDGE_TYPES.expert,
      'p2_anchored',
      'neutral',
    )
    const startedAt = Date.now()
    let providerResponse
    let costUsd = 0
    let row
    try {
      providerResponse = await callProvider(CONFIG, prompts)
      costUsd = calculateCost(CONFIG, providerResponse.usage)
      const result = normalizeResult(firstJsonObject(providerResponse.text))
      row = {
        condition_id: condition.id,
        completed_at: new Date().toISOString(),
        elapsed_ms: Date.now() - startedAt,
        config: condition,
        ok: true,
        usage: providerResponse.usage,
        cost_usd: Math.round(costUsd * 1_000_000) / 1_000_000,
        response_metadata: providerResponse.response_metadata || null,
        result,
      }
      console.log(`ok ${condition.id}: score=${result.overall_score} cost=$${costUsd.toFixed(4)}`)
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
        raw_output: providerResponse?.text?.slice(0, 6_000),
        error: error instanceof Error ? error.message : String(error),
      }
      console.log(`error ${condition.id}: ${row.error}`)
    }
    await fs.appendFile(RESULTS_PATH, `${JSON.stringify(row)}\n`)
    rows.push(row)
  }

  const summary = summarize(rows, conditions)
  await fs.writeFile(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`)
  console.log(`Summary: ${SUMMARY_PATH}`)
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
