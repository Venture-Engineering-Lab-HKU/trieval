#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

import {
  CONFIGS,
  JUDGE_TYPES,
  buildPrompts,
  calculateCost,
  callProvider,
  firstJsonObject,
  loadDecks,
  loadEnvFile,
  normalizeResult,
} from './run-trieval-provider-pilot.mjs'

const ROOT = process.cwd()
const OUT_DIR = path.resolve('reports/trieval-experiment/memory/gemini-5deck-sequences')
const RESULTS_PATH = path.join(OUT_DIR, 'results.jsonl')
const PLAN_PATH = path.join(OUT_DIR, 'plan.json')
const SUMMARY_PATH = path.join(OUT_DIR, 'summary.json')
const CONFIG_ID = 'gemini-3.5-flash'
const CONFIG = CONFIGS[CONFIG_ID]
const REPEATS = 3
const SEQUENCE_LENGTH = 5

function compactMemory(memory) {
  return memory.map((entry) => ({
    deck_id: entry.deck_id,
    team_name: entry.team_name,
    rubric_scores: Object.fromEntries(
      Object.entries(entry.result.rubrics).map(([id, value]) => [id, value.score]),
    ),
    overall_score: entry.result.overall_score,
    recommendation: entry.result.recommendation,
    confidence: entry.result.confidence,
  }))
}

function memoryInstruction(mode, memory) {
  if (mode === 'no_memory') {
    return `Evaluation memory condition: no memory.
Judge this deck independently; no previous deck evaluation is available.`
  }

  return `Evaluation memory condition: prior-evaluation memory.
The following earlier evaluation summaries are calibration context only.
Do not treat prior-deck scores or facts as evidence for the current deck.
Do not copy a previous score; evaluate the current deck from its own evidence.
Prior evaluations:
${JSON.stringify(compactMemory(memory))}`
}

function injectMemory(prompts, mode, memory) {
  const marker = '\nDeck:'
  const insertion = `\n\n${memoryInstruction(mode, memory)}`
  return {
    ...prompts,
    user: prompts.user.includes(marker)
      ? prompts.user.replace(marker, `${insertion}${marker}`)
      : `${prompts.user}${insertion}`,
  }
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

function latestRows(rows) {
  const latest = new Map()
  for (const row of rows) latest.set(row.condition_id, row)
  return latest
}

function buildBlocks(decks) {
  const base = decks.slice(0, SEQUENCE_LENGTH)
  const orders = {
    forward: base,
    reverse: [...base].reverse(),
  }
  const blocks = []
  for (const memoryMode of ['no_memory', 'memory']) {
    for (const [order, sequence] of Object.entries(orders)) {
      for (let repeat = 1; repeat <= REPEATS; repeat += 1) {
        blocks.push({
          id: `${memoryMode}__${order}__repeat-${repeat}`,
          memory_mode: memoryMode,
          order,
          repeat,
          deck_ids: sequence.map((deck) => deck.id),
          sequence,
        })
      }
    }
  }
  return blocks
}

function conditionId(block, position, deck) {
  return `${block.id}__position-${position + 1}__${deck.id}`
}

function summarize(rows, blocks) {
  const latest = [...latestRows(rows).values()]
  const successful = latest.filter((row) => row.ok)
  const byMode = {}
  for (const mode of ['no_memory', 'memory']) {
    const modeRows = successful.filter((row) => row.config.memory_mode === mode)
    const scores = modeRows.map((row) => row.result.overall_score)
    const mean = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null
    byMode[mode] = {
      completed_conditions: modeRows.length,
      mean_overall_score: mean === null ? null : Math.round(mean * 10) / 10,
      min_overall_score: scores.length ? Math.min(...scores) : null,
      max_overall_score: scores.length ? Math.max(...scores) : null,
      cost_usd: Math.round(modeRows.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0) * 1_000_000) / 1_000_000,
    }
  }
  return {
    schema_version: 1,
    model: CONFIG.model,
    condition_count: blocks.length * SEQUENCE_LENGTH,
    successful_count: successful.length,
    failure_count: latest.filter((row) => !row.ok).length,
    total_attempts: rows.length,
    by_memory_mode: byMode,
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  await loadEnvFile(path.resolve('.env.local'))
  if (!process.env[CONFIG.keyEnv] && !dryRun) throw new Error(`Missing ${CONFIG.keyEnv}`)

  const decks = await loadDecks({
    manifest: path.resolve('reports/trieval-experiment/deck-manifest.json'),
    variants: path.resolve('reports/trieval-experiment/pdf-variants/variant-manifest.json'),
    maxDecks: SEQUENCE_LENGTH,
  })
  const blocks = buildBlocks(decks)
  await fs.mkdir(OUT_DIR, { recursive: true })
  await fs.writeFile(PLAN_PATH, `${JSON.stringify({
    schema_version: 1,
    model: CONFIG.model,
    prompt_variant: 'p2_anchored',
    judge_type: 'expert',
    persona_variant: 'neutral',
    representation: 'text_linear',
    sequence_length: SEQUENCE_LENGTH,
    repeats: REPEATS,
    condition_count: blocks.length * SEQUENCE_LENGTH,
    blocks: blocks.map(({ sequence: _sequence, ...block }) => block),
  }, null, 2)}\n`)
  console.log(`Prepared ${blocks.length * SEQUENCE_LENGTH} memory conditions in ${PLAN_PATH}`)
  if (dryRun) return

  const rows = await readRows()
  let latest = latestRows(rows)
  for (const block of blocks) {
    const ids = block.sequence.map((deck, position) => conditionId(block, position, deck))
    if (ids.every((id) => latest.get(id)?.ok)) {
      console.log(`skip complete block ${block.id}`)
      continue
    }

    const memory = []
    console.log(`run block ${block.id}`)
    for (let position = 0; position < block.sequence.length; position += 1) {
      const deck = block.sequence[position]
      const id = conditionId(block, position, deck)
      const prompts = injectMemory(
        buildPrompts(deck, JUDGE_TYPES.expert, 'p2_anchored', 'neutral'),
        block.memory_mode,
        memory,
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
          condition_id: id,
          completed_at: new Date().toISOString(),
          elapsed_ms: Date.now() - startedAt,
          config: {
            config_id: CONFIG_ID,
            provider: CONFIG.provider,
            model: CONFIG.model,
            deck_id: deck.id,
            team_name: deck.teamName,
            representation: deck.representation,
            judge_type: 'expert',
            prompt_variant: 'p2_anchored',
            persona_variant: 'neutral',
            memory_mode: block.memory_mode,
            sequence_order: block.order,
            sequence_position: position + 1,
            repeat: block.repeat,
            prior_deck_ids: memory.map((entry) => entry.deck_id),
          },
          ok: true,
          usage: providerResponse.usage,
          cost_usd: Math.round(costUsd * 1_000_000) / 1_000_000,
          response_metadata: providerResponse.response_metadata || null,
          result,
        }
        if (block.memory_mode === 'memory') {
          memory.push({
            deck_id: deck.id,
            team_name: deck.teamName,
            result,
          })
        }
        console.log(`ok ${id}: score=${result.overall_score} cost=$${costUsd.toFixed(4)}`)
      } catch (error) {
        row = {
          condition_id: id,
          completed_at: new Date().toISOString(),
          elapsed_ms: Date.now() - startedAt,
          config: {
            config_id: CONFIG_ID,
            provider: CONFIG.provider,
            model: CONFIG.model,
            deck_id: deck.id,
            team_name: deck.teamName,
            memory_mode: block.memory_mode,
            sequence_order: block.order,
            sequence_position: position + 1,
            repeat: block.repeat,
            prior_deck_ids: memory.map((entry) => entry.deck_id),
          },
          ok: false,
          usage: providerResponse?.usage,
          cost_usd: providerResponse ? Math.round(costUsd * 1_000_000) / 1_000_000 : undefined,
          response_metadata: providerResponse?.response_metadata || null,
          raw_output: providerResponse?.text?.slice(0, 6_000),
          error: error instanceof Error ? error.message : String(error),
        }
        console.log(`error ${id}: ${row.error}`)
      }
      await fs.appendFile(RESULTS_PATH, `${JSON.stringify(row)}\n`)
      rows.push(row)
      latest = latestRows(rows)
    }
  }

  const summary = summarize(rows, blocks)
  await fs.writeFile(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`)
  console.log(`Summary: ${SUMMARY_PATH}`)
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
