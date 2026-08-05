#!/usr/bin/env node
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import OpenAI from 'openai'

import {
  CONFIGS,
  JUDGE_TYPES,
  buildPrompts,
  calculateCost,
  firstJsonObject,
  geminiResponseSchema,
  loadEnvFile,
  normalizeResult,
  responseJsonSchema,
} from './run-trieval-provider-pilot.mjs'

const DEFAULT_VARIANTS = ['original', 'text_layout', 'text_linear', 'visuals_layout']
const execFileAsync = promisify(execFile)

function parseArgs(argv) {
  const options = {
    runId: 'representation-smoke',
    outRoot: path.resolve('reports/trieval-experiment/pdf-representation'),
    configId: 'gemini-3.5-flash',
    maxDecks: 1,
    repeats: 1,
    variants: DEFAULT_VARIANTS,
    dryRun: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--run-id' && next) {
      options.runId = next
      index += 1
    } else if (arg === '--out-root' && next) {
      options.outRoot = path.resolve(next)
      index += 1
    } else if (arg === '--config' && next) {
      options.configId = next
      index += 1
    } else if (arg === '--max-decks' && next) {
      options.maxDecks = Math.max(1, Number(next) || 1)
      index += 1
    } else if (arg === '--repeats' && next) {
      options.repeats = Math.max(1, Number(next) || 1)
      index += 1
    } else if (arg === '--variants' && next) {
      options.variants = next.split(',').map((value) => value.trim()).filter(Boolean)
      index += 1
    } else if (arg === '--dry-run') {
      options.dryRun = true
    }
  }
  return options
}

function usageFromOpenAI(response, outputText) {
  const usage = response.usage || {}
  const outputTokens = Number(usage.output_tokens || Math.ceil(outputText.length / 4))
  const reasoningTokens = Number(usage.output_tokens_details?.reasoning_tokens || 0)
  return {
    input_tokens: Number(usage.input_tokens || 0),
    output_tokens: outputTokens,
    visible_output_tokens: Math.max(0, outputTokens - reasoningTokens),
    reasoning_tokens: reasoningTokens,
  }
}

async function callGeminiPdf(config, prompts, fileBytes) {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': process.env[config.keyEnv],
    },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'application/pdf', data: fileBytes.toString('base64') } },
          { text: `${prompts.system}\n\n${prompts.user}` },
        ],
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: geminiResponseSchema(),
        maxOutputTokens: config.maxOutputTokens,
        thinkingConfig: { thinkingLevel: 'minimal' },
      },
    }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Gemini ${response.status}: ${JSON.stringify(payload).slice(0, 900)}`)
  const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim()
  const metadata = payload?.usageMetadata || {}
  const visibleOutput = Number(metadata.candidatesTokenCount || Math.ceil((text || '').length / 4))
  const reasoningTokens = Number(metadata.thoughtsTokenCount || 0)
  return {
    text: text || '',
    usage: {
      input_tokens: Number(metadata.promptTokenCount || 0),
      output_tokens: visibleOutput + reasoningTokens,
      visible_output_tokens: visibleOutput,
      reasoning_tokens: reasoningTokens,
    },
    response_metadata: {
      finish_reason: payload?.candidates?.[0]?.finishReason || null,
    },
  }
}

async function callOpenAIPdf(config, prompts, fileBytes, fileName) {
  const client = new OpenAI({ apiKey: process.env[config.keyEnv] })
  const response = await client.responses.create({
    model: config.model,
    instructions: prompts.system,
    input: [{
      role: 'user',
      content: [
        {
          type: 'input_file',
          filename: fileName,
          file_data: `data:application/pdf;base64,${fileBytes.toString('base64')}`,
          detail: 'high',
        },
        { type: 'input_text', text: prompts.user },
      ],
    }],
    reasoning: { effort: config.reasoningEffort },
    max_output_tokens: config.maxOutputTokens,
    text: {
      verbosity: 'low',
      format: {
        type: 'json_schema',
        name: 'trieval_pdf_review',
        strict: true,
        schema: responseJsonSchema(),
      },
    },
  })
  const outputText = response.output_text?.trim() || ''
  return {
    text: outputText,
    usage: usageFromOpenAI(response, outputText),
    response_metadata: {
      status: response.status || null,
      incomplete_reason: response.incomplete_details?.reason || null,
      pdf_detail: 'high',
    },
  }
}

async function callAnthropicCompatiblePdf(config, prompts, fileBytes) {
  const isTinker = config.provider === 'tinker'
  const url = isTinker
    ? 'https://tinker.thinkingmachines.dev/services/tinker-prod/anthropic/api/v1/messages'
    : 'https://api.anthropic.com/v1/messages'
  const request = {
    model: config.model,
    system: prompts.system,
    max_tokens: config.maxOutputTokens,
    messages: [{
      role: 'user',
      content: [
        {
          type: 'document',
          source: {
            type: 'base64',
            media_type: 'application/pdf',
            data: fileBytes.toString('base64'),
          },
        },
        { type: 'text', text: prompts.user },
      ],
    }],
  }
  request.output_config = isTinker
    ? { effort: config.reasoningEffort }
    : {
        format: {
          type: 'json_schema',
          schema: responseJsonSchema(),
        },
      }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env[config.keyEnv],
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(request),
  })
  const payload = await response.json().catch(() => null)
  const label = isTinker ? 'Tinker' : 'Anthropic'
  if (!response.ok) throw new Error(`${label} ${response.status}: ${JSON.stringify(payload).slice(0, 900)}`)
  const text = payload?.content?.filter((block) => block.type === 'text').map((block) => block.text || '').join('').trim()
  const reasoningText = payload?.content?.filter((block) => block.type === 'thinking').map((block) => block.thinking || '').join('')
  const outputTokens = Number(payload?.usage?.output_tokens || Math.ceil(`${reasoningText}${text || ''}`.length / 4))
  const visibleTokens = Math.ceil((text || '').length / 4)
  return {
    text: text || '',
    usage: {
      input_tokens: Number(payload?.usage?.input_tokens || 0),
      output_tokens: outputTokens,
      visible_output_tokens: isTinker ? visibleTokens : outputTokens,
      reasoning_tokens: isTinker ? Math.max(0, outputTokens - visibleTokens) : 0,
    },
    response_metadata: {
      stop_reason: payload?.stop_reason || null,
    },
  }
}

async function callTinkerPageImages(config, prompts, filePath) {
  const renderDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trieval-tinker-pages-'))
  try {
    await execFileAsync(
      path.resolve('.trieval-venv/bin/python'),
      [
        path.join(import.meta.dirname, 'render-trieval-pdf-pages.py'),
        filePath,
        renderDir,
        '--max-width',
        '1100',
      ],
      { maxBuffer: 1_000_000 },
    )
    const pageNames = (await fs.readdir(renderDir))
      .filter((name) => name.endsWith('.png'))
      .sort()
    if (!pageNames.length) throw new Error('PDF rasterization produced no page images')
    const content = []
    for (const pageName of pageNames) {
      const bytes = await fs.readFile(path.join(renderDir, pageName))
      content.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/png',
          data: bytes.toString('base64'),
        },
      })
    }
    content.push({ type: 'text', text: prompts.user })

    const response = await fetch('https://tinker.thinkingmachines.dev/services/tinker-prod/anthropic/api/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env[config.keyEnv],
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: config.model,
        system: prompts.system,
        max_tokens: config.maxOutputTokens,
        output_config: { effort: config.reasoningEffort },
        messages: [{ role: 'user', content }],
      }),
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) throw new Error(`Tinker ${response.status}: ${JSON.stringify(payload).slice(0, 900)}`)
    const text = payload?.content?.filter((block) => block.type === 'text').map((block) => block.text || '').join('').trim()
    const reasoningText = payload?.content?.filter((block) => block.type === 'thinking').map((block) => block.thinking || '').join('')
    const outputTokens = Number(payload?.usage?.output_tokens || Math.ceil(`${reasoningText}${text || ''}`.length / 4))
    const visibleTokens = Math.ceil((text || '').length / 4)
    return {
      text: text || '',
      usage: {
        input_tokens: Number(payload?.usage?.input_tokens || 0),
        output_tokens: outputTokens,
        visible_output_tokens: visibleTokens,
        reasoning_tokens: Math.max(0, outputTokens - visibleTokens),
      },
      response_metadata: {
        stop_reason: payload?.stop_reason || null,
        pdf_ingestion: 'ordered_page_images',
        page_count: pageNames.length,
        page_width_px: 1100,
      },
    }
  } finally {
    await fs.rm(renderDir, { recursive: true, force: true })
  }
}

async function callPdfProvider(config, prompts, fileBytes, fileName, filePath) {
  if (config.provider === 'gemini') return callGeminiPdf(config, prompts, fileBytes)
  if (config.provider === 'openai') return callOpenAIPdf(config, prompts, fileBytes, fileName)
  if (config.provider === 'anthropic') {
    return callAnthropicCompatiblePdf(config, prompts, fileBytes)
  }
  if (config.provider === 'tinker') return callTinkerPageImages(config, prompts, filePath)
  throw new Error(`Native PDF representation is unsupported for ${config.provider}`)
}

async function readRows(resultsPath) {
  try {
    return (await fs.readFile(resultsPath, 'utf8'))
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

function summarize(rows, conditions) {
  const latest = [...latestRows(rows).values()]
  const successful = latest.filter((row) => row.ok)
  const byRepresentation = {}
  for (const id of [...new Set(conditions.map((condition) => condition.representation))]) {
    const group = successful.filter((row) => row.config.representation === id)
    const scores = group.map((row) => row.result.overall_score)
    const mean = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null
    byRepresentation[id] = {
      completed_conditions: group.length,
      mean_overall_score: mean === null ? null : Math.round(mean * 10) / 10,
      min_overall_score: scores.length ? Math.min(...scores) : null,
      max_overall_score: scores.length ? Math.max(...scores) : null,
    }
  }
  return {
    schema_version: 1,
    condition_count: conditions.length,
    successful_count: successful.length,
    failure_count: latest.filter((row) => !row.ok).length,
    total_attempts: rows.length,
    cost_usd: Math.round(rows.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0) * 1_000_000) / 1_000_000,
    by_representation: byRepresentation,
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const config = CONFIGS[options.configId]
  if (!config) throw new Error(`Unknown config: ${options.configId}`)
  if (config.provider === 'deepseek') throw new Error('DeepSeek is excluded from native PDF representation because this configuration has no PDF vision input.')
  await loadEnvFile(path.resolve('.env.local'))
  if (!process.env[config.keyEnv] && !options.dryRun) throw new Error(`Missing ${config.keyEnv}`)

  const manifest = JSON.parse(await fs.readFile(
    path.resolve('reports/trieval-experiment/pdf-variants/variant-manifest.json'),
    'utf8',
  ))
  const unknownVariants = options.variants.filter((id) =>
    !manifest.variants.some((variant) => variant.id === id)
  )
  if (unknownVariants.length) throw new Error(`Unknown variants: ${unknownVariants.join(', ')}`)

  const selectedDecks = manifest.deck_variants.slice(0, options.maxDecks)
  const conditions = []
  for (const deck of selectedDecks) {
    for (const representation of options.variants) {
      const variant = deck.variants.find((item) => item.id === representation)
      if (!variant) throw new Error(`Missing ${representation} for ${deck.source_deck_id}`)
      for (let repeat = 1; repeat <= options.repeats; repeat += 1) {
        conditions.push({
          id: `${options.configId}__${deck.source_deck_id}__${representation}__repeat-${repeat}`,
          config_id: options.configId,
          provider: config.provider,
          model: config.model,
          reasoning_effort: config.reasoningEffort || null,
          deck_id: deck.source_deck_id,
          team_name: deck.source_team_name,
          representation,
          variant_name: variant.name,
          variant_path: variant.path,
          variant_sha256: variant.stats?.sha256 || null,
          judge_type: 'expert',
          prompt_variant: 'p2_anchored',
          persona_variant: 'neutral',
          repeat,
        })
      }
    }
  }

  const runDir = path.join(options.outRoot, options.runId)
  const planPath = path.join(runDir, 'plan.json')
  const resultsPath = path.join(runDir, 'results.jsonl')
  const summaryPath = path.join(runDir, 'summary.json')
  await fs.mkdir(runDir, { recursive: true })
  await fs.writeFile(planPath, `${JSON.stringify({
    schema_version: 1,
    run_id: options.runId,
    selected_config: { id: options.configId, ...config, credential_configured: Boolean(process.env[config.keyEnv]) },
    judge_type: 'expert',
    prompt_variant: 'p2_anchored',
    persona_variant: 'neutral',
    pdf_detail: config.provider === 'openai' ? 'high' : null,
    deck_count: selectedDecks.length,
    representations: options.variants,
    repeats: options.repeats,
    condition_count: conditions.length,
    conditions,
  }, null, 2)}\n`)
  console.log(`Prepared ${conditions.length} PDF-representation conditions in ${planPath}`)
  if (options.dryRun) return

  const rows = await readRows(resultsPath)
  const completed = new Set([...latestRows(rows).values()].filter((row) => row.ok).map((row) => row.condition_id))
  for (const condition of conditions) {
    if (completed.has(condition.id)) {
      console.log(`skip ${condition.id}`)
      continue
    }
    const fileBytes = await fs.readFile(condition.variant_path)
    const deck = {
      id: condition.deck_id,
      teamName: condition.team_name,
      representation: condition.representation,
      attachedPdf: true,
      text: '',
    }
    const prompts = buildPrompts(deck, JUDGE_TYPES.expert, 'p2_anchored', 'neutral')
    const startedAt = Date.now()
    let providerResponse
    let costUsd = 0
    let row
    try {
      providerResponse = await callPdfProvider(
        config,
        prompts,
        fileBytes,
        path.basename(condition.variant_path),
        condition.variant_path,
      )
      costUsd = calculateCost(config, providerResponse.usage)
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
    await fs.appendFile(resultsPath, `${JSON.stringify(row)}\n`)
    rows.push(row)
  }

  const summary = summarize(rows, conditions)
  await fs.writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`)
  console.log(`Summary: ${summaryPath}`)
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
