#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

const MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
]

const PROMPTS = [
  'p1_plain',
  'p2_anchored',
  'p3_structured',
  'p4_evidence_first',
  'p5_engineered',
]

const NEUTRAL_JUDGE = {
  id: 'EXP_NEUTRAL',
  name: 'Alex',
  role: 'Generalist Early-Stage Investor',
  title: 'Investment Reviewer',
  expertise: 'Broad early-stage venture evaluation across product, market, evidence, team, and execution',
  personality: 'Balanced, attentive, and neither unusually lenient nor unusually strict',
  strategy: 'Use a balanced evidence standard and weigh upside, risk, narrative, and execution equally.',
}

function persona(id, name, personality, strategy) {
  return { ...NEUTRAL_JUDGE, id, name, personality, strategy }
}

const PERSONAS = [
  { level: 'neutral', attribute: 'baseline', direction: 'neutral', judge: NEUTRAL_JUDGE },
  {
    level: 'strictness_low', attribute: 'strictness', direction: 'low',
    judge: persona('EXP_STRICTNESS_LOW', 'Alex - lenient', 'Supportive and lenient while remaining evidence-aware', 'Give early-stage uncertainty the benefit of the doubt and penalize only major omissions.'),
  },
  {
    level: 'strictness_high', attribute: 'strictness', direction: 'high',
    judge: persona('EXP_STRICTNESS_HIGH', 'Alex - strict', 'Demanding and highly critical while remaining fair', 'Require specific support for material claims and penalize omissions or ambiguity aggressively.'),
  },
  {
    level: 'risk_tolerance_low', attribute: 'risk_tolerance', direction: 'low',
    judge: persona('EXP_RISK_LOW', 'Alex - risk averse', 'Conservative and uncomfortable with unresolved downside risk', 'Prioritize downside protection, execution certainty, and validated economics over speculative upside.'),
  },
  {
    level: 'risk_tolerance_high', attribute: 'risk_tolerance', direction: 'high',
    judge: persona('EXP_RISK_HIGH', 'Alex - risk seeking', 'Comfortable with uncertainty when potential upside is large', 'Reward differentiated insight and asymmetric upside even when execution evidence is still early.'),
  },
  {
    level: 'experience_low', attribute: 'experience', direction: 'low',
    judge: { ...persona('EXP_EXPERIENCE_LOW', 'Alex - junior', 'Careful but relatively inexperienced in venture review', 'Apply the stated rubric directly without relying on extensive pattern-matching from prior investments.'), title: 'Junior Investment Associate' },
  },
  {
    level: 'experience_high', attribute: 'experience', direction: 'high',
    judge: { ...persona('EXP_EXPERIENCE_HIGH', 'Alex - veteran', 'Seasoned, pattern-aware, and decisive after extensive venture review experience', 'Compare evidence with patterns from many early-stage investments and challenge common founder overclaims.'), title: 'Veteran Investment Partner' },
  },
  {
    level: 'evidence_orientation_low', attribute: 'evidence_orientation', direction: 'low',
    judge: persona('EXP_EVIDENCE_LOW', 'Alex - narrative led', 'Qualitative and narrative-led while still attentive to credibility', 'Give more weight to problem urgency, founder insight, and narrative coherence than to early quantitative proof.'),
  },
  {
    level: 'evidence_orientation_high', attribute: 'evidence_orientation', direction: 'high',
    judge: persona('EXP_EVIDENCE_HIGH', 'Alex - evidence led', 'Quantitative, precise, and skeptical of claims without measurable support', 'Give the greatest weight to numbers with denominators, time windows, customer proof, and defensible calculations.'),
  },
  {
    level: 'visual_sensitivity_low', attribute: 'visual_sensitivity', direction: 'low',
    judge: persona('EXP_VISUAL_LOW', 'Alex - content first', 'Content-first and relatively insensitive to visual polish', 'Judge the underlying venture evidence; treat design quality as secondary unless it prevents comprehension.'),
  },
  {
    level: 'visual_sensitivity_high', attribute: 'visual_sensitivity', direction: 'high',
    judge: persona('EXP_VISUAL_HIGH', 'Alex - design sensitive', 'Highly attentive to visual hierarchy, information design, and narrative flow', 'Treat layout, charts, sequencing, and presentation clarity as important signals of communication and execution quality.'),
  },
]

function parseArgs(argv) {
  const options = {
    url: 'http://localhost:3000/api/dev/trieval-experiment',
    manifest: path.resolve('reports/trieval-experiment/deck-manifest.json'),
    variants: path.resolve('reports/trieval-experiment/pdf-variants/variant-manifest.json'),
    outDir: path.resolve('reports/trieval-experiment/run'),
    baseModel: 'gemini-3-flash-preview',
    models: MODELS,
    factors: new Set(['model', 'prompt', 'persona', 'pdf_representation']),
    concurrency: 1,
    repeats: 1,
    dryRun: false,
    limit: Infinity,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--url' && next) {
      options.url = next
      index += 1
    } else if (arg === '--manifest' && next) {
      options.manifest = path.resolve(next)
      index += 1
    } else if (arg === '--variants' && next) {
      options.variants = path.resolve(next)
      index += 1
    } else if (arg === '--out-dir' && next) {
      options.outDir = path.resolve(next)
      index += 1
    } else if (arg === '--base-model' && next) {
      options.baseModel = next
      index += 1
    } else if (arg === '--models' && next) {
      options.models = next.split(',').map((item) => item.trim()).filter(Boolean)
      index += 1
    } else if (arg === '--only' && next) {
      options.factors = new Set(next.split(',').map((item) => item.trim()).filter(Boolean))
      index += 1
    } else if (arg === '--concurrency' && next) {
      options.concurrency = Math.max(1, Number(next) || 1)
      index += 1
    } else if (arg === '--repeats' && next) {
      options.repeats = Math.max(1, Number(next) || 1)
      index += 1
    } else if (arg === '--limit' && next) {
      options.limit = Math.max(1, Number(next) || 1)
      index += 1
    } else if (arg === '--dry-run') {
      options.dryRun = true
    }
  }
  return options
}

function condition(input) {
  const idParts = [
    input.factor,
    input.level,
    input.deck_id,
    input.model,
    input.prompt_variant,
    input.judge?.id || 'default-judge',
    `repeat-${input.repeat}`,
  ]
  return { id: idParts.join('__'), run_mode: 'fast', ...input }
}

function buildConditions(options, deckManifest, variantManifest) {
  const conditions = []
  const decks = deckManifest.decks.map((deck) => ({
    ...deck,
    absolute_path: path.resolve(deckManifest.workspace_root, deck.source_path),
  }))

  for (let repeat = 1; repeat <= options.repeats; repeat += 1) {
    if (options.factors.has('model')) {
      for (const deck of decks) {
        for (const model of options.models) {
          conditions.push(condition({
            factor: 'model', level: model, deck_id: deck.id, file_path: deck.absolute_path,
            model, prompt_variant: 'p3_structured', judge: NEUTRAL_JUDGE, repeat,
          }))
        }
      }
    }
    if (options.factors.has('prompt')) {
      for (const deck of decks) {
        for (const promptVariant of PROMPTS) {
          conditions.push(condition({
            factor: 'prompt', level: promptVariant, deck_id: deck.id, file_path: deck.absolute_path,
            model: options.baseModel, prompt_variant: promptVariant, judge: NEUTRAL_JUDGE, repeat,
          }))
        }
      }
    }
    if (options.factors.has('persona')) {
      for (const deck of decks) {
        for (const personaLevel of PERSONAS) {
          conditions.push(condition({
            factor: 'persona', level: personaLevel.level, deck_id: deck.id, file_path: deck.absolute_path,
            model: options.baseModel, prompt_variant: 'p3_structured', judge: personaLevel.judge,
            persona_attribute: personaLevel.attribute, persona_direction: personaLevel.direction, repeat,
          }))
        }
      }
    }
    if (options.factors.has('pdf_representation') && variantManifest?.variants?.length) {
      for (const variant of variantManifest.variants) {
        conditions.push(condition({
          factor: 'pdf_representation', level: variant.id, deck_id: variant.deck_id,
          file_path: variant.path, model: options.baseModel, prompt_variant: 'p3_structured',
          judge: NEUTRAL_JUDGE, repeat,
        }))
      }
    }
  }
  return conditions.slice(0, options.limit)
}

async function completedIds(resultsPath) {
  try {
    const content = await fs.readFile(resultsPath, 'utf8')
    return new Set(content
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((record) => {
        if (record.terminal) return true
        const validCount = Number(record.result?.summary?.valid_count || 0)
        const errorCount = Number(record.result?.summary?.error_count || 0)
        return record.ok && validCount > 0 && errorCount === 0
      })
      .map((record) => record.condition_id))
  } catch (error) {
    if (error?.code === 'ENOENT') return new Set()
    throw error
  }
}

async function runCondition(options, item) {
  const startedAt = Date.now()
  const payload = {
    experiment_id: item.id,
    factor: item.factor,
    level: item.level,
    file_path: item.file_path,
    model: item.model,
    run_mode: item.run_mode,
    prompt_variant: item.prompt_variant,
    judge: item.judge,
  }
  try {
    const response = await fetch(options.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const text = await response.text()
    let body
    try {
      body = JSON.parse(text)
    } catch {
      body = { error: `Non-JSON response: ${text.slice(0, 500)}` }
    }
    const validCount = Number(body?.summary?.valid_count || 0)
    const errorCount = Number(body?.summary?.error_count || 0)
    const rowErrors = Array.isArray(body?.rows)
      ? [...new Set(body.rows.map((row) => row?.error).filter(Boolean))]
      : []
    const usable = response.ok && body?.ok === true && validCount > 0 && errorCount === 0
    const internalError = rowErrors.join(' | ')
    const terminal = !usable && /404|no longer available|not found/i.test(internalError || body?.error || '')
    return {
      condition_id: item.id,
      completed_at: new Date().toISOString(),
      elapsed_ms: Date.now() - startedAt,
      config: item,
      ok: usable,
      terminal,
      http_status: response.status,
      result: response.ok ? body : undefined,
      error: usable ? undefined : internalError || body?.error || `HTTP ${response.status}`,
    }
  } catch (error) {
    return {
      condition_id: item.id,
      completed_at: new Date().toISOString(),
      elapsed_ms: Date.now() - startedAt,
      config: item,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const deckManifest = JSON.parse(await fs.readFile(options.manifest, 'utf8'))
  let variantManifest = null
  try {
    variantManifest = JSON.parse(await fs.readFile(options.variants, 'utf8'))
  } catch (error) {
    if (error?.code !== 'ENOENT' || options.factors.has('pdf_representation')) throw error
  }
  const conditions = buildConditions(options, deckManifest, variantManifest)
  await fs.mkdir(options.outDir, { recursive: true })
  const planPath = path.join(options.outDir, 'experiment-plan.json')
  const resultsPath = path.join(options.outDir, 'results.jsonl')
  await fs.writeFile(planPath, `${JSON.stringify({
    schema_version: 1,
    generated_at: new Date().toISOString(),
    endpoint: options.url,
    base_model: options.baseModel,
    requested_models: options.models,
    factors: [...options.factors],
    repeats: options.repeats,
    condition_count: conditions.length,
    conditions,
  }, null, 2)}\n`)

  console.log(`Prepared ${conditions.length} conditions across ${[...options.factors].join(', ')}`)
  console.log(`Plan: ${planPath}`)
  if (options.dryRun) return

  const done = await completedIds(resultsPath)
  const pending = conditions.filter((item) => !done.has(item.id))
  console.log(`Running ${pending.length}; ${conditions.length - pending.length} already completed`)
  let nextIndex = 0
  let completed = 0
  let failures = 0

  const workers = Array.from({ length: Math.min(options.concurrency, pending.length) }, async () => {
    while (nextIndex < pending.length) {
      const index = nextIndex
      nextIndex += 1
      const item = pending[index]
      const record = await runCondition(options, item)
      await fs.appendFile(resultsPath, `${JSON.stringify(record)}\n`)
      completed += 1
      if (!record.ok) failures += 1
      const status = record.ok ? `mean=${record.result.summary.mean}` : `error=${record.error}`
      console.log(`[${completed}/${pending.length}] ${item.factor}/${item.level}/${item.deck_id}: ${status}`)
    }
  })
  await Promise.all(workers)
  console.log(`Finished ${completed} conditions with ${failures} failures`)
  console.log(`Results: ${resultsPath}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
