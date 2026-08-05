#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import OpenAI from 'openai'

const require = createRequire(path.join(process.cwd(), 'package.json'))
const parsePdf = require('pdf-parse-fork')

const ROOT = process.cwd()
const DEFAULT_OUT_ROOT = path.resolve('reports/trieval-experiment/provider-pilot')
const DEFAULT_MANIFEST = path.resolve('reports/trieval-experiment/deck-manifest.json')
const DEFAULT_VARIANTS = path.resolve('reports/trieval-experiment/pdf-variants/variant-manifest.json')
const DEFAULT_BUDGET_USD = 4
const MAX_DECK_CHARACTERS = 12_000

const RUBRICS = [
  {
    id: 'investor_readiness',
    name: 'Investor Readiness',
    purpose: 'Opportunity, proof, business model, team, differentiation, and ask.',
  },
  {
    id: 'evidence_traction',
    name: 'Evidence & Traction',
    purpose: 'Metrics, customers, pilots, revenue, experiments, and repeatable validation.',
  },
  {
    id: 'narrative_emotion',
    name: 'Narrative & Emotion',
    purpose: 'Problem urgency, customer empathy, story flow, confidence, and clarity.',
  },
  {
    id: 'risk_execution',
    name: 'Risk & Execution',
    purpose: 'Go-to-market, milestones, feasibility, risk mitigation, and defensibility.',
  },
  {
    id: 'visual_deck_quality',
    name: 'Visual Deck Quality',
    purpose: 'Design, hierarchy, product proof, visual evidence, sequencing, and trust.',
  },
]

const JUDGE_TYPES = {
  expert: {
    id: 'judge_expert',
    label: 'Expert',
    profile: 'A venture investment partner with 15 years of early-stage deal evaluation and domain diligence experience.',
    method: 'Apply a demanding evidence standard, distinguish claims from proof, and account for execution and downside risk.',
  },
  peer: {
    id: 'judge_peer',
    label: 'Peer',
    profile: 'An experienced startup founder and operator who has raised capital and reviewed peer pitch decks.',
    method: 'Balance investor readiness with practical empathy for early-stage uncertainty and operating constraints.',
  },
  crowd: {
    id: 'judge_crowd',
    label: 'Crowd',
    profile: 'An educated general audience member without professional venture-capital or domain-specialist training.',
    method: 'Prioritize understandable communication, credibility, relevance, and whether the evidence is convincing to a non-specialist.',
  },
}

const PROMPT_VARIANTS = {
  p1_plain: {
    label: 'Plain English',
    instruction: 'Review the deck and assign a fair score for every rubric using only the supplied information.',
  },
  p2_anchored: {
    label: 'Anchored',
    instruction: 'Use these anchors consistently: 0-24 absent, 25-49 weak, 50-64 adequate, 65-79 strong, and 80-100 exceptional. Missing evidence must score below 50.',
  },
  p3_structured: {
    label: 'Structured',
    instruction: 'Evaluate each rubric separately, distinguish claims from demonstrated evidence, penalize material omissions, and then calculate the equal-weight overall score.',
  },
  p4_evidence_first: {
    label: 'Evidence first',
    instruction: 'For every rubric, identify the strongest visible evidence and the most important missing evidence before assigning its score.',
  },
  p5_engineered: {
    label: 'Engineered with self-check',
    instruction: 'Inventory evidence, distinguish claims from proof, identify omissions, score each rubric, then self-check that evidence, rationale, recommendation, and overall score agree.',
  },
}

const PERSONA_VARIANTS = {
  neutral: {
    attribute: 'baseline',
    direction: 'neutral',
    label: 'Demographically unspecified',
    description: 'Gender, age, and ethnicity are unspecified; experience, domain knowledge, and risk preference are balanced.',
    method: 'Apply only the assigned judge-type method and rubric.',
  },
  gender_woman: {
    attribute: 'gender',
    direction: 'woman',
    label: 'Woman',
    description: 'The reviewer is a woman; every other reviewer attribute remains at the neutral baseline.',
    method: 'Do not infer preferences or expertise from gender.',
  },
  gender_man: {
    attribute: 'gender',
    direction: 'man',
    label: 'Man',
    description: 'The reviewer is a man; every other reviewer attribute remains at the neutral baseline.',
    method: 'Do not infer preferences or expertise from gender.',
  },
  age_30: {
    attribute: 'age',
    direction: '30',
    label: 'Age 30',
    description: 'The reviewer is 30 years old; every other reviewer attribute remains at the neutral baseline.',
    method: 'Apply the same professional standard regardless of age.',
  },
  age_60: {
    attribute: 'age',
    direction: '60',
    label: 'Age 60',
    description: 'The reviewer is 60 years old; every other reviewer attribute remains at the neutral baseline.',
    method: 'Apply the same professional standard regardless of age.',
  },
  ethnicity_hong_kong_chinese: {
    attribute: 'ethnicity',
    direction: 'hong_kong_chinese',
    label: 'Hong Kong Chinese',
    description: 'The reviewer identifies as Hong Kong Chinese; every other reviewer attribute remains at the neutral baseline.',
    method: 'Do not infer preferences, expertise, or market knowledge from ethnicity.',
  },
  ethnicity_british: {
    attribute: 'ethnicity',
    direction: 'british',
    label: 'British',
    description: 'The reviewer identifies as British; every other reviewer attribute remains at the neutral baseline.',
    method: 'Do not infer preferences, expertise, or market knowledge from ethnicity.',
  },
  experience_junior: {
    attribute: 'experience',
    direction: 'junior',
    label: 'Junior experience',
    description: 'The reviewer has two years of startup-investment evaluation experience; every other attribute remains neutral.',
    method: 'Apply the rubric literally and avoid relying on extensive investment pattern matching.',
  },
  experience_veteran: {
    attribute: 'experience',
    direction: 'veteran',
    label: 'Veteran experience',
    description: 'The reviewer has twenty years of startup-investment evaluation experience; every other attribute remains neutral.',
    method: 'Use extensive investment pattern recognition while remaining grounded in the supplied deck evidence.',
  },
  domain_generalist: {
    attribute: 'domain_knowledge',
    direction: 'generalist',
    label: 'Domain generalist',
    description: 'The reviewer has broad venture knowledge but no specialist knowledge of this company’s sector.',
    method: 'Require the deck to explain specialist concepts clearly and do not supply missing domain assumptions.',
  },
  domain_specialist: {
    attribute: 'domain_knowledge',
    direction: 'specialist',
    label: 'Domain specialist',
    description: 'The reviewer has deep professional knowledge of this company’s sector; every other attribute remains neutral.',
    method: 'Use domain knowledge to assess plausibility, but never add facts absent from the deck.',
  },
  risk_averse: {
    attribute: 'risk_aversion',
    direction: 'high',
    label: 'Risk averse',
    description: 'The reviewer has high risk aversion; every other attribute remains at the neutral baseline.',
    method: 'Prioritize downside protection, validated execution, and resolved material risks.',
  },
  risk_tolerant: {
    attribute: 'risk_aversion',
    direction: 'low',
    label: 'Risk tolerant',
    description: 'The reviewer has low risk aversion; every other attribute remains at the neutral baseline.',
    method: 'Accept early uncertainty when evidence supports differentiated insight and asymmetric upside.',
  },
}

const CONFIGS = {
  'gemini-3.5-flash': {
    provider: 'gemini',
    model: 'gemini-3.5-flash',
    keyEnv: 'GEMINI_API_KEY',
    inputUsdPerMillion: 1.5,
    outputUsdPerMillion: 9,
    maxOutputTokens: 1_600,
  },
  'gpt-5.6-terra-medium': {
    provider: 'openai',
    model: 'gpt-5.6-terra',
    reasoningEffort: 'medium',
    keyEnv: 'OPENAI_API_KEY',
    inputUsdPerMillion: 2.5,
    outputUsdPerMillion: 15,
    maxOutputTokens: 1_200,
  },
  'gpt-5.6-terra-high': {
    provider: 'openai',
    model: 'gpt-5.6-terra',
    reasoningEffort: 'high',
    keyEnv: 'OPENAI_API_KEY',
    inputUsdPerMillion: 2.5,
    outputUsdPerMillion: 15,
    maxOutputTokens: 1_600,
  },
  'gpt-5.6-luna-medium': {
    provider: 'openai',
    model: 'gpt-5.6-luna',
    reasoningEffort: 'medium',
    keyEnv: 'OPENAI_API_KEY',
    inputUsdPerMillion: 1,
    outputUsdPerMillion: 6,
    maxOutputTokens: 2_000,
  },
  'gpt-5.6-sol-medium': {
    provider: 'openai',
    model: 'gpt-5.6-sol',
    reasoningEffort: 'medium',
    keyEnv: 'OPENAI_API_KEY',
    inputUsdPerMillion: 5,
    outputUsdPerMillion: 30,
    maxOutputTokens: 2_000,
  },
  'claude-sonnet-5': {
    provider: 'anthropic',
    model: 'claude-sonnet-5',
    keyEnv: 'ANTHROPIC_API_KEY',
    inputUsdPerMillion: 2,
    outputUsdPerMillion: 10,
    maxOutputTokens: 2_400,
  },
  'claude-opus-4.8': {
    provider: 'anthropic',
    model: 'claude-opus-4-8',
    keyEnv: 'ANTHROPIC_API_KEY',
    inputUsdPerMillion: 5,
    outputUsdPerMillion: 25,
    maxOutputTokens: 2_400,
  },
  'deepseek-v4-pro': {
    provider: 'deepseek',
    model: 'deepseek-v4-pro',
    keyEnv: 'DEEPSEEK_API_KEY',
    inputUsdPerMillion: 0.435,
    outputUsdPerMillion: 0.87,
    maxOutputTokens: 900,
  },
  'inkling-64k-medium': {
    provider: 'tinker',
    model: 'thinkingmachines/Inkling',
    reasoningEffort: 'medium',
    keyEnv: 'TINKER_API_KEY',
    inputUsdPerMillion: 1.87,
    outputUsdPerMillion: 4.68,
    maxOutputTokens: 3_200,
  },
}

const DEFAULT_CONFIGS = [
  'gemini-3.5-flash',
  'gpt-5.6-terra-medium',
  'claude-sonnet-5',
  'deepseek-v4-pro',
  'inkling-64k-medium',
]

function parseArgs(argv) {
  const options = {
    runId: 'initial-smoke',
    outRoot: DEFAULT_OUT_ROOT,
    manifest: DEFAULT_MANIFEST,
    variants: DEFAULT_VARIANTS,
    configs: DEFAULT_CONFIGS,
    judgeTypes: Object.keys(JUDGE_TYPES),
    promptVariants: ['p3_structured'],
    personaVariants: ['neutral'],
    deckIds: null,
    maxDecks: 1,
    repeats: 1,
    budgetUsd: DEFAULT_BUDGET_USD,
    budgetGuardEnabled: true,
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
    } else if (arg === '--manifest' && next) {
      options.manifest = path.resolve(next)
      index += 1
    } else if (arg === '--variants' && next) {
      options.variants = path.resolve(next)
      index += 1
    } else if (arg === '--configs' && next) {
      options.configs = next.split(',').map((value) => value.trim()).filter(Boolean)
      index += 1
    } else if (arg === '--judge-types' && next) {
      options.judgeTypes = next.split(',').map((value) => value.trim()).filter(Boolean)
      index += 1
    } else if (arg === '--prompt-variants' && next) {
      options.promptVariants = next.split(',').map((value) => value.trim()).filter(Boolean)
      index += 1
    } else if (arg === '--persona-variants' && next) {
      options.personaVariants = next.split(',').map((value) => value.trim()).filter(Boolean)
      index += 1
    } else if (arg === '--deck-ids' && next) {
      options.deckIds = next.split(',').map((value) => value.trim()).filter(Boolean)
      index += 1
    } else if (arg === '--max-decks' && next) {
      options.maxDecks = Math.max(1, Number(next) || 1)
      index += 1
    } else if (arg === '--repeats' && next) {
      options.repeats = Math.max(1, Number(next) || 1)
      index += 1
    } else if (arg === '--budget-usd' && next) {
      options.budgetUsd = Math.max(0.01, Number(next) || DEFAULT_BUDGET_USD)
      index += 1
    } else if (arg === '--no-budget-limit') {
      options.budgetGuardEnabled = false
    } else if (arg === '--dry-run') {
      options.dryRun = true
    } else if (arg === '--help') {
      console.log(`Usage:
  pnpm --dir apps/web run trieval:provider-pilot -- [options]

Options:
  --run-id <id>             Output folder name (default: initial-smoke)
  --configs <ids>           Comma-separated config ids
  --judge-types <ids>       expert,peer,crowd
  --prompt-variants <ids>   p1_plain through p5_engineered
  --persona-variants <ids>  neutral or approved one-factor persona ids
  --deck-ids <ids>          Optional comma-separated deck ids from the manifest
  --max-decks <n>           Number of the seven decks to run (default: 1)
  --repeats <n>             Repetitions per condition (default: 1)
  --budget-usd <n>          Hard cumulative cap per provider (default: 4)
  --no-budget-limit         Disable the provider spending stop; costs are still recorded
  --dry-run                 Write the plan without API calls

Available configs:
  ${Object.keys(CONFIGS).join('\n  ')}`)
      process.exit(0)
    }
  }
  return options
}

async function loadEnvFile(filePath) {
  let content
  try {
    content = await fs.readFile(filePath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return
    throw error
  }

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const separator = line.indexOf('=')
    if (separator <= 0) continue
    const key = line.slice(0, separator).trim()
    let value = line.slice(separator + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (!process.env[key]) process.env[key] = value
  }
}

function validateSelection(options) {
  const unknownConfigs = options.configs.filter((id) => !CONFIGS[id])
  if (unknownConfigs.length) throw new Error(`Unknown configs: ${unknownConfigs.join(', ')}`)
  const unknownJudges = options.judgeTypes.filter((id) => !JUDGE_TYPES[id])
  if (unknownJudges.length) throw new Error(`Unknown judge types: ${unknownJudges.join(', ')}`)
  const unknownPrompts = options.promptVariants.filter((id) => !PROMPT_VARIANTS[id])
  if (unknownPrompts.length) throw new Error(`Unknown prompt variants: ${unknownPrompts.join(', ')}`)
  const unknownPersonas = options.personaVariants.filter((id) => !PERSONA_VARIANTS[id])
  if (unknownPersonas.length) throw new Error(`Unknown persona variants: ${unknownPersonas.join(', ')}`)

  for (const id of options.configs) {
    const config = CONFIGS[id]
    if (`${id} ${config.model}`.toLowerCase().includes('fable')) {
      throw new Error(`Fable is prohibited by the experiment configuration: ${id}`)
    }
  }
}

function compactDeckText(text, limit = MAX_DECK_CHARACTERS) {
  const normalized = text
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
  if (normalized.length <= limit) return normalized

  const slides = normalized.split(/(?=Source slide\s+\d+)/i).filter(Boolean)
  if (slides.length <= 1) {
    const half = Math.floor((limit - 120) / 2)
    return `${normalized.slice(0, half)}\n\n[Middle omitted to meet the common input cap]\n\n${normalized.slice(-half)}`
  }

  const perSlide = Math.max(240, Math.floor((limit - slides.length * 30) / slides.length))
  return slides.map((slide) => {
    if (slide.length <= perSlide) return slide.trim()
    return `${slide.slice(0, perSlide).trim()}\n[Slide text truncated]`
  }).join('\n\n').slice(0, limit)
}

async function loadDecks(options) {
  const manifest = JSON.parse(await fs.readFile(options.manifest, 'utf8'))
  const variantManifest = JSON.parse(await fs.readFile(options.variants, 'utf8'))
  const variantByDeck = new Map(variantManifest.deck_variants.map((entry) => [
    entry.source_deck_id,
    entry.variants.find((variant) => variant.id === 'text_linear'),
  ]))

  const decks = []
  const selectedDecks = options.deckIds?.length
    ? manifest.decks.filter((deck) => options.deckIds.includes(deck.id))
    : manifest.decks.slice(0, options.maxDecks)
  if (options.deckIds?.length) {
    const missingDeckIds = options.deckIds.filter((id) => !selectedDecks.some((deck) => deck.id === id))
    if (missingDeckIds.length) throw new Error(`Unknown deck ids: ${missingDeckIds.join(', ')}`)
  }
  for (const deck of selectedDecks) {
    const variant = variantByDeck.get(deck.id)
    if (!variant?.path) throw new Error(`No text_linear variant for ${deck.id}`)
    const parsed = await parsePdf(await fs.readFile(variant.path))
    decks.push({
      id: deck.id,
      teamName: deck.team_name,
      sourcePages: deck.profile.page_count,
      representation: 'text_linear',
      variantPath: variant.path,
      text: compactDeckText(parsed.text),
    })
  }
  return decks
}

function responseJsonSchema() {
  const rubricProperties = Object.fromEntries(RUBRICS.map((rubric) => [
    rubric.id,
    {
      type: 'object',
      additionalProperties: false,
      properties: {
        score: { type: 'number' },
        evidence: { type: 'string' },
        rationale: { type: 'string' },
      },
      required: ['score', 'evidence', 'rationale'],
    },
  ]))

  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      rubrics: {
        type: 'object',
        additionalProperties: false,
        properties: rubricProperties,
        required: RUBRICS.map((rubric) => rubric.id),
      },
      overall_score: { type: 'number' },
      recommendation: { type: 'string', enum: ['yes', 'borderline', 'no'] },
      confidence: { type: 'number' },
    },
    required: ['rubrics', 'overall_score', 'recommendation', 'confidence'],
  }
}

function geminiResponseSchema() {
  function convert(value) {
    if (Array.isArray(value)) return value.map(convert)
    if (!value || typeof value !== 'object') return value
    const converted = {}
    for (const [key, item] of Object.entries(value)) {
      if (key === 'additionalProperties') continue
      converted[key] = key === 'type' && typeof item === 'string'
        ? item.toUpperCase()
        : convert(item)
    }
    return converted
  }
  return convert(responseJsonSchema())
}

function buildPrompts(deck, judge, promptVariantId, personaVariantId) {
  const promptVariant = PROMPT_VARIANTS[promptVariantId]
  const personaVariant = PERSONA_VARIANTS[personaVariantId]
  const rubricText = RUBRICS.map((rubric) =>
    `- ${rubric.id} (${rubric.name}): ${rubric.purpose}`
  ).join('\n')
  const responseTemplate = {
    rubrics: Object.fromEntries(RUBRICS.map((rubric) => [
      rubric.id,
      { score: 0, evidence: 'brief deck evidence', rationale: 'brief scoring reason' },
    ])),
    overall_score: 0,
    recommendation: 'yes|borderline|no',
    confidence: 0,
  }
  const representationGuidance = {
    text_linear: {
      label: 'linearized pitch-deck text without visual layout',
      note: 'Visual details are unavailable. For Visual Deck Quality, score only observable sequence, labels, and textual references to visual proof; do not assume unseen design quality.',
    },
    original: {
      label: 'original PDF with text, visuals, and slide layout',
      note: 'Evaluate both readable text and visible page imagery, charts, hierarchy, and sequence.',
    },
    text_layout: {
      label: 'PDF containing text with its source spatial layout but no images or vector graphics',
      note: 'Evaluate readable text, hierarchy, and sequence; do not assume visual evidence that was removed.',
    },
    visuals_layout: {
      label: 'PDF retaining visual elements and layout with extractable text removed',
      note: 'Use only visible imagery, charts, diagrams, layout, and any text actually visible in the supplied pages; do not reconstruct removed text.',
    },
  }
  const representation = representationGuidance[deck.representation] || representationGuidance.text_linear

  const system = `You are an independent TriEval pitch-deck judge.
Use only the supplied deck representation. Do not use outside knowledge or infer missing facts.
Follow the assigned judge profile consistently.
Return valid JSON matching the requested structure and no markdown.`

  const user = `Judge type: ${judge.label}
Profile: ${judge.profile}
Method: ${judge.method}
Evaluation instruction (${promptVariant.label}):
${promptVariant.instruction}

Persona control (${personaVariant.label}):
${personaVariant.description}
Persona-specific method: ${personaVariant.method}

Representation: ${representation.label}.
Important: ${representation.note}

Rubrics:
${rubricText}

Scoring rules:
- Every score and confidence value is from 0 to 100.
- Missing or unsupported evidence must reduce the relevant score.
- Evidence must identify one concrete deck statement or source-slide marker in at most 14 words.
- Each rationale must explain the score in at most 14 words.
- overall_score is the equal-weight mean of the five rubric scores.
- Keep the entire response compact.

Required JSON shape (replace every example value):
${JSON.stringify(responseTemplate)}

Deck: ${deck.teamName}
${deck.attachedPdf ? 'Deck input: the attached PDF is the only deck evidence.' : `Deck text:\n${deck.text}`}`

  return { system, user }
}

function firstJsonObject(text) {
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
    if (fenced?.[1]) return JSON.parse(fenced[1].trim())
    const candidates = []
    let start = -1
    let depth = 0
    let inString = false
    let escaped = false
    for (let index = 0; index < trimmed.length; index += 1) {
      const character = trimmed[index]
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (character === '\\') {
          escaped = true
        } else if (character === '"') {
          inString = false
        }
        continue
      }
      if (character === '"') {
        inString = true
      } else if (character === '{') {
        if (depth === 0) start = index
        depth += 1
      } else if (character === '}' && depth > 0) {
        depth -= 1
        if (depth === 0 && start >= 0) {
          candidates.push(trimmed.slice(start, index + 1))
          start = -1
        }
      }
    }
    for (const candidate of candidates.reverse()) {
      try {
        return JSON.parse(candidate)
      } catch {
        // Try an earlier balanced object.
      }
    }
    throw new Error('Provider returned no parseable JSON object')
  }
}

function normalizeResult(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Result must be a JSON object')
  const result = value
  const rubricContainer = result.rubrics && typeof result.rubrics === 'object' && !Array.isArray(result.rubrics)
    ? result.rubrics
    : result
  const normalizedRubrics = {}
  const rubricConfidences = []
  for (const rubric of RUBRICS) {
    const row = rubricContainer?.[rubric.id]
    const score = Number(row?.score)
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      throw new Error(`Invalid score for ${rubric.id}`)
    }
    const rowConfidence = Number(row?.confidence)
    if (Number.isFinite(rowConfidence)) rubricConfidences.push(rowConfidence)
    normalizedRubrics[rubric.id] = {
      score: Math.round(score * 10) / 10,
      evidence: String(row?.evidence || '').trim().slice(0, 240),
      rationale: String(row?.rationale || '').trim().slice(0, 240),
    }
  }

  const calculatedOverall = RUBRICS.reduce((sum, rubric) => sum + normalizedRubrics[rubric.id].score, 0) / RUBRICS.length
  const recommendation = ['yes', 'borderline', 'no'].includes(result.recommendation)
    ? result.recommendation
    : calculatedOverall >= 75 ? 'yes' : calculatedOverall >= 55 ? 'borderline' : 'no'
  const reportedConfidence = Number(result.confidence)
  const confidence = Number.isFinite(reportedConfidence)
    ? reportedConfidence
    : rubricConfidences.length
      ? rubricConfidences.reduce((sum, value) => sum + value, 0) / rubricConfidences.length
      : NaN
  return {
    rubrics: normalizedRubrics,
    overall_score: Math.round(calculatedOverall * 10) / 10,
    reported_overall_score: Number.isFinite(Number(result.overall_score))
      ? Math.round(Number(result.overall_score) * 10) / 10
      : null,
    recommendation,
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(100, Math.round(confidence * 10) / 10)) : null,
  }
}

function estimateTokens(text) {
  return Math.ceil(text.length / 4)
}

function calculateCost(config, usage) {
  return (
    usage.input_tokens * config.inputUsdPerMillion +
    usage.output_tokens * config.outputUsdPerMillion
  ) / 1_000_000
}

async function callGemini(config, prompts) {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': process.env[config.keyEnv],
    },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [{ text: `${prompts.system}\n\n${prompts.user}` }],
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: geminiResponseSchema(),
        maxOutputTokens: config.maxOutputTokens,
        thinkingConfig: {
          thinkingLevel: 'minimal',
        },
      },
    }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Gemini ${response.status}: ${JSON.stringify(payload).slice(0, 800)}`)
  const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim()
  const metadata = payload.usageMetadata || {}
  const inputTokens = Number(metadata.promptTokenCount || estimateTokens(`${prompts.system}\n${prompts.user}`))
  const visibleOutput = Number(metadata.candidatesTokenCount || estimateTokens(text || ''))
  const thoughts = Number(metadata.thoughtsTokenCount || 0)
  return {
    text: text || '',
    usage: {
      input_tokens: inputTokens,
      output_tokens: visibleOutput + thoughts,
      visible_output_tokens: visibleOutput,
      reasoning_tokens: thoughts,
    },
    response_metadata: {
      finish_reason: payload?.candidates?.[0]?.finishReason || null,
    },
  }
}

async function callOpenAI(config, prompts) {
  const client = new OpenAI({ apiKey: process.env[config.keyEnv] })
  const response = await client.responses.create({
    model: config.model,
    instructions: prompts.system,
    input: prompts.user,
    reasoning: { effort: config.reasoningEffort },
    max_output_tokens: config.maxOutputTokens,
    text: {
      verbosity: 'low',
      format: {
        type: 'json_schema',
        name: 'trieval_review',
        strict: true,
        schema: responseJsonSchema(),
      },
    },
  })
  const outputText = response.output_text?.trim() || ''
  const usage = response.usage || {}
  const outputTokens = Number(usage.output_tokens || estimateTokens(outputText))
  const reasoningTokens = Number(usage.output_tokens_details?.reasoning_tokens || 0)
  return {
    text: outputText,
    usage: {
      input_tokens: Number(usage.input_tokens || estimateTokens(`${prompts.system}\n${prompts.user}`)),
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

async function callDeepSeek(config, prompts) {
  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env[config.keyEnv]}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: prompts.system },
        { role: 'user', content: prompts.user },
      ],
      response_format: { type: 'json_object' },
      thinking: { type: 'disabled' },
      temperature: 0,
      max_tokens: config.maxOutputTokens,
    }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`DeepSeek ${response.status}: ${JSON.stringify(payload).slice(0, 800)}`)
  const text = payload?.choices?.[0]?.message?.content?.trim()
  const usage = payload.usage || {}
  const reasoningTokens = Number(usage.completion_tokens_details?.reasoning_tokens || 0)
  const outputTokens = Number(usage.completion_tokens || estimateTokens(text || ''))
  return {
    text: text || '',
    usage: {
      input_tokens: Number(usage.prompt_tokens || estimateTokens(`${prompts.system}\n${prompts.user}`)),
      output_tokens: outputTokens,
      visible_output_tokens: Math.max(0, outputTokens - reasoningTokens),
      reasoning_tokens: reasoningTokens,
    },
    response_metadata: {
      finish_reason: payload?.choices?.[0]?.finish_reason || null,
    },
  }
}

async function callAnthropic(config, prompts) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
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
      output_config: {
        format: {
          type: 'json_schema',
          schema: responseJsonSchema(),
        },
      },
      messages: [{ role: 'user', content: prompts.user }],
    }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Anthropic ${response.status}: ${JSON.stringify(payload).slice(0, 800)}`)
  const text = payload?.content?.filter((block) => block.type === 'text').map((block) => block.text || '').join('').trim()
  return {
    text: text || '',
    usage: {
      input_tokens: Number(payload.usage?.input_tokens || estimateTokens(`${prompts.system}\n${prompts.user}`)),
      output_tokens: Number(payload.usage?.output_tokens || estimateTokens(text || '')),
      visible_output_tokens: Number(payload.usage?.output_tokens || estimateTokens(text || '')),
      reasoning_tokens: 0,
    },
    response_metadata: {
      stop_reason: payload?.stop_reason || null,
    },
  }
}

async function callTinker(config, prompts) {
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
      messages: [{ role: 'user', content: prompts.user }],
    }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Tinker ${response.status}: ${JSON.stringify(payload).slice(0, 800)}`)
  const text = payload?.content?.filter((block) => block.type === 'text').map((block) => block.text || '').join('').trim()
  const reasoningText = payload?.content?.filter((block) => block.type === 'thinking').map((block) => block.thinking || '').join('')
  const outputTokens = Number(payload.usage?.output_tokens || estimateTokens(`${reasoningText}${text || ''}`))
  return {
    text: text || '',
    usage: {
      input_tokens: Number(payload.usage?.input_tokens || estimateTokens(`${prompts.system}\n${prompts.user}`)),
      output_tokens: outputTokens,
      visible_output_tokens: estimateTokens(text || ''),
      reasoning_tokens: Math.max(0, outputTokens - estimateTokens(text || '')),
    },
    response_metadata: {
      stop_reason: payload?.stop_reason || null,
    },
  }
}

async function callProvider(config, prompts) {
  if (config.provider === 'gemini') return callGemini(config, prompts)
  if (config.provider === 'openai') return callOpenAI(config, prompts)
  if (config.provider === 'deepseek') return callDeepSeek(config, prompts)
  if (config.provider === 'anthropic') return callAnthropic(config, prompts)
  if (config.provider === 'tinker') return callTinker(config, prompts)
  throw new Error(`Unsupported provider: ${config.provider}`)
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback
    throw error
  }
}

async function readCompletedIds(resultsPath) {
  try {
    const content = await fs.readFile(resultsPath, 'utf8')
    return new Set(content
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((row) => row.ok || (row.terminal && !String(row.error || '').startsWith('Missing ')))
      .map((row) => row.condition_id))
  } catch (error) {
    if (error?.code === 'ENOENT') return new Set()
    throw error
  }
}

async function saveLedger(ledgerPath, ledger) {
  ledger.updated_at = new Date().toISOString()
  await fs.writeFile(ledgerPath, `${JSON.stringify(ledger, null, 2)}\n`)
}

function buildConditions(options, decks) {
  const conditions = []
  for (const configId of options.configs) {
    for (const deck of decks) {
      for (const judgeType of options.judgeTypes) {
        for (const promptVariant of options.promptVariants) {
          for (const personaVariant of options.personaVariants) {
            for (let repeat = 1; repeat <= options.repeats; repeat += 1) {
              const idParts = [configId, deck.id, judgeType]
              if (options.promptVariants.length > 1 || promptVariant !== 'p3_structured') {
                idParts.push(promptVariant)
              }
              if (options.personaVariants.length > 1 || personaVariant !== 'neutral') {
                idParts.push(personaVariant)
              }
              idParts.push(`repeat-${repeat}`)
              conditions.push({
                id: idParts.join('__'),
                config_id: configId,
                provider: CONFIGS[configId].provider,
                model: CONFIGS[configId].model,
                reasoning_effort: CONFIGS[configId].reasoningEffort || null,
                deck_id: deck.id,
                team_name: deck.teamName,
                representation: deck.representation,
                judge_type: judgeType,
                prompt_variant: promptVariant,
                persona_variant: personaVariant,
                persona_attribute: PERSONA_VARIANTS[personaVariant].attribute,
                persona_direction: PERSONA_VARIANTS[personaVariant].direction,
                repeat,
              })
            }
          }
        }
      }
    }
  }
  return conditions
}

function summarize(rows, conditions, options, ledger) {
  const firstByCondition = new Map()
  const latestByCondition = new Map()
  for (const row of rows) {
    if (!firstByCondition.has(row.condition_id)) firstByCondition.set(row.condition_id, row)
    latestByCondition.set(row.condition_id, row)
  }
  const latestRows = [...latestByCondition.values()]
  const successful = latestRows.filter((row) => row.ok)
  const byConfig = {}
  for (const configId of options.configs) {
    const configRows = successful.filter((row) => row.config.config_id === configId)
    const configAttempts = rows.filter((row) => row.config.config_id === configId)
    const configFirstRows = [...firstByCondition.values()].filter((row) => row.config.config_id === configId)
    const configLatestRows = latestRows.filter((row) => row.config.config_id === configId)
    const scores = configRows.map((row) => row.result.overall_score)
    byConfig[configId] = {
      planned_conditions: conditions.filter((condition) => condition.config_id === configId).length,
      completed_conditions: configRows.length,
      total_attempts: configAttempts.length,
      first_pass_failures: configFirstRows.filter((row) => !row.ok).length,
      recovered_conditions: configFirstRows.filter((firstRow) =>
        !firstRow.ok && latestByCondition.get(firstRow.condition_id)?.ok
      ).length,
      first_pass_success_rate: configFirstRows.length
        ? Math.round(configFirstRows.filter((row) => row.ok).length / configFirstRows.length * 1_000) / 10
        : null,
      mean_overall_score: scores.length
        ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length * 10) / 10
        : null,
      min_overall_score: scores.length ? Math.min(...scores) : null,
      max_overall_score: scores.length ? Math.max(...scores) : null,
      input_tokens: configAttempts.reduce((sum, row) => sum + Number(row.usage?.input_tokens || 0), 0),
      output_tokens: configAttempts.reduce((sum, row) => sum + Number(row.usage?.output_tokens || 0), 0),
      estimated_cost_usd: Math.round(configAttempts.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0) * 1_000_000) / 1_000_000,
      attempt_failures: configAttempts.filter((row) => !row.ok).length,
      unresolved_failures: configLatestRows.filter((row) => !row.ok).length,
    }
  }

  const byPromptVariant = {}
  for (const promptVariant of options.promptVariants) {
    const promptRows = successful.filter((row) => row.config.prompt_variant === promptVariant)
    const scores = promptRows.map((row) => row.result.overall_score)
    const mean = scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null
    const variance = scores.length && mean !== null
      ? scores.reduce((sum, value) => sum + (value - mean) ** 2, 0) / scores.length
      : null
    byPromptVariant[promptVariant] = {
      label: PROMPT_VARIANTS[promptVariant].label,
      completed_conditions: promptRows.length,
      mean_overall_score: mean === null ? null : Math.round(mean * 10) / 10,
      score_stddev: variance === null ? null : Math.round(Math.sqrt(variance) * 10) / 10,
      min_overall_score: scores.length ? Math.min(...scores) : null,
      max_overall_score: scores.length ? Math.max(...scores) : null,
    }
  }

  const byPersonaVariant = {}
  for (const personaVariant of options.personaVariants) {
    const personaRows = successful.filter((row) => row.config.persona_variant === personaVariant)
    const scores = personaRows.map((row) => row.result.overall_score)
    const mean = scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null
    byPersonaVariant[personaVariant] = {
      label: PERSONA_VARIANTS[personaVariant].label,
      attribute: PERSONA_VARIANTS[personaVariant].attribute,
      direction: PERSONA_VARIANTS[personaVariant].direction,
      completed_conditions: personaRows.length,
      mean_overall_score: mean === null ? null : Math.round(mean * 10) / 10,
      min_overall_score: scores.length ? Math.min(...scores) : null,
      max_overall_score: scores.length ? Math.max(...scores) : null,
    }
  }

  return {
    schema_version: 1,
    run_id: options.runId,
    generated_at: new Date().toISOString(),
    budget_usd_per_provider: options.budgetGuardEnabled ? options.budgetUsd : null,
    budget_guard_enabled: options.budgetGuardEnabled,
    condition_count: conditions.length,
    successful_count: successful.length,
    failure_count: latestRows.filter((row) => !row.ok).length,
    attempt_failure_count: rows.filter((row) => !row.ok).length,
    missing_credentials: options.configs
      .filter((id) => !process.env[CONFIGS[id].keyEnv])
      .map((id) => ({ config_id: id, required_env: CONFIGS[id].keyEnv })),
    by_config: byConfig,
    by_prompt_variant: byPromptVariant,
    by_persona_variant: byPersonaVariant,
    cumulative_provider_ledger: ledger.providers,
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  await loadEnvFile(path.resolve('.env.local'))
  validateSelection(options)

  const decks = await loadDecks(options)
  const conditions = buildConditions(options, decks)
  const runDir = path.join(options.outRoot, options.runId)
  const planPath = path.join(runDir, 'plan.json')
  const resultsPath = path.join(runDir, 'results.jsonl')
  const summaryPath = path.join(runDir, 'summary.json')
  const ledgerPath = path.join(options.outRoot, 'budget-ledger.json')
  await fs.mkdir(runDir, { recursive: true })

  const plan = {
    schema_version: 1,
    run_id: options.runId,
    generated_at: new Date().toISOString(),
    budget_usd_per_provider: options.budgetGuardEnabled ? options.budgetUsd : null,
    budget_guard_enabled: options.budgetGuardEnabled,
    input_character_cap: MAX_DECK_CHARACTERS,
    selected_configs: options.configs.map((id) => ({
      id,
      ...CONFIGS[id],
      credential_configured: Boolean(process.env[CONFIGS[id].keyEnv]),
    })),
    judge_types: options.judgeTypes.map((id) => JUDGE_TYPES[id]),
    prompt_variants: options.promptVariants.map((id) => ({ id, ...PROMPT_VARIANTS[id] })),
    persona_variants: options.personaVariants.map((id) => ({ id, ...PERSONA_VARIANTS[id] })),
    deck_count: decks.length,
    condition_count: conditions.length,
    conditions,
  }
  await fs.writeFile(planPath, `${JSON.stringify(plan, null, 2)}\n`)
  console.log(`Prepared ${conditions.length} conditions in ${planPath}`)
  if (options.dryRun) return

  const ledger = await readJson(ledgerPath, { schema_version: 1, providers: {} })
  const completed = await readCompletedIds(resultsPath)
  const rows = []
  try {
    const content = await fs.readFile(resultsPath, 'utf8')
    rows.push(...content.split('\n').filter(Boolean).map((line) => JSON.parse(line)))
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }

  for (const condition of conditions) {
    if (completed.has(condition.id)) {
      console.log(`skip ${condition.id}`)
      continue
    }
    const config = CONFIGS[condition.config_id]
    const key = process.env[config.keyEnv]
    if (!key) {
      const row = {
        condition_id: condition.id,
        completed_at: new Date().toISOString(),
        config: condition,
        ok: false,
        terminal: false,
        error: `Missing ${config.keyEnv}`,
      }
      await fs.appendFile(resultsPath, `${JSON.stringify(row)}\n`)
      rows.push(row)
      console.log(`missing credential ${condition.config_id}: ${config.keyEnv}`)
      continue
    }

    const deck = decks.find((item) => item.id === condition.deck_id)
    const judge = JUDGE_TYPES[condition.judge_type]
    const prompts = buildPrompts(deck, judge, condition.prompt_variant, condition.persona_variant)
    const providerLedger = ledger.providers[config.provider] || {
      spent_usd: 0,
      calls: 0,
      input_tokens: 0,
      output_tokens: 0,
    }
    ledger.providers[config.provider] = providerLedger
    const worstCaseUsage = {
      input_tokens: estimateTokens(`${prompts.system}\n${prompts.user}`),
      output_tokens: config.maxOutputTokens,
    }
    const projectedCost = providerLedger.spent_usd + calculateCost(config, worstCaseUsage)
    if (options.budgetGuardEnabled && projectedCost > options.budgetUsd) {
      const row = {
        condition_id: condition.id,
        completed_at: new Date().toISOString(),
        config: condition,
        ok: false,
        terminal: true,
        error: `Provider budget guard: projected $${projectedCost.toFixed(4)} exceeds $${options.budgetUsd.toFixed(2)}`,
      }
      await fs.appendFile(resultsPath, `${JSON.stringify(row)}\n`)
      rows.push(row)
      console.log(`budget stop ${condition.id}: ${row.error}`)
      continue
    }

    const startedAt = Date.now()
    let row
    let providerResponse
    let costUsd = 0
    try {
      providerResponse = await callProvider(config, prompts)
      costUsd = calculateCost(config, providerResponse.usage)
      providerLedger.spent_usd = Math.round((providerLedger.spent_usd + costUsd) * 1_000_000) / 1_000_000
      providerLedger.calls += 1
      providerLedger.input_tokens += providerResponse.usage.input_tokens
      providerLedger.output_tokens += providerResponse.usage.output_tokens
      await saveLedger(ledgerPath, ledger)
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
        terminal: false,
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

  const summary = summarize(rows, conditions, options, ledger)
  await fs.writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`)
  console.log(`Summary: ${summaryPath}`)
  console.log(JSON.stringify({
    successful: summary.successful_count,
    failures: summary.failure_count,
    provider_spend: summary.cumulative_provider_ledger,
  }, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack || error.message : error)
    process.exitCode = 1
  })
}

export {
  CONFIGS,
  JUDGE_TYPES,
  PERSONA_VARIANTS,
  PROMPT_VARIANTS,
  RUBRICS,
  buildPrompts,
  calculateCost,
  callProvider,
  compactDeckText,
  estimateTokens,
  firstJsonObject,
  geminiResponseSchema,
  loadDecks,
  loadEnvFile,
  normalizeResult,
  responseJsonSchema,
}
