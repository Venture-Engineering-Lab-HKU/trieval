import { getVenturePitchReviewRubrics } from '@/lib/profiles/default-venture-profile'
import { withOpikSpan } from '@/lib/observability/opik'

export type GeminiDirectCriterion = {
  id: string
  name: string
  weight: number
  description: string
}

export type GeminiDirectRubric = {
  id: string
  name: string
  purpose: string
  criteria: GeminiDirectCriterion[]
}

export type GeminiDirectJudge = {
  id: string
  name: string
  role: string
  title: string
  expertise: string
  personality: string
  strategy: string
}

export type GeminiDirectRunMode = 'fast' | 'full'

export type GeminiDirectPromptVariant =
  | 'p1_plain'
  | 'p2_anchored'
  | 'p3_structured'
  | 'p4_evidence_first'
  | 'p5_engineered'

export const GEMINI_DIRECT_PROMPT_VARIANTS: Array<{
  id: GeminiDirectPromptVariant
  name: string
  description: string
}> = [
  {
    id: 'p1_plain',
    name: 'Plain English',
    description: 'Minimal plain-English review instruction with the required JSON fields.',
  },
  {
    id: 'p2_anchored',
    name: 'Anchored scoring',
    description: 'Adds explicit score anchors and missing-evidence handling.',
  },
  {
    id: 'p3_structured',
    name: 'Structured TriEval',
    description: 'The current structured TriEval instruction and visual-review rules.',
  },
  {
    id: 'p4_evidence_first',
    name: 'Evidence first',
    description: 'Requires visible evidence identification before assigning a score.',
  },
  {
    id: 'p5_engineered',
    name: 'Engineered with self-check',
    description: 'Adds evidence checks, missing-evidence penalties, grounding, and a consistency self-check.',
  },
]

export type GeminiDirectReviewRow = {
  file: string
  rubric_id: string
  rubric_name: string
  judge_id: string
  judge_name: string
  run_mode?: GeminiDirectRunMode
  overall_score?: number
  scores?: Record<string, number | null>
  recommendation?: string
  strengths?: string[]
  concerns?: string[]
  recommendations?: string[]
  overall_visual_grounding?: string
  criterion_reasoning?: Record<string, string>
  slide_references?: Array<{ slide_number?: number | string; reason?: string }>
  judge_specific_take?: string
  repaired_json?: boolean
  error?: string | null
}

export type GeminiDirectLabSummary = {
  valid_count: number
  error_count: number
  mean: number
  median: number | null
  min: number | null
  max: number | null
  stddev: number
  pct_ge_70: number
  pct_ge_80: number
  pct_ge_90: number
  nonzero_bins: number
  max_bin_share: number
  mean_panel_range: number
  differentiated_panel_pct: number
  histogram: Record<string, number>
}

export type GeminiDirectLabResult = {
  ok: true
  file_name: string
  model: string
  run_mode: GeminiDirectRunMode
  prompt_variant: GeminiDirectPromptVariant
  duration_ms: number
  rows: GeminiDirectReviewRow[]
  summary: GeminiDirectLabSummary
  by_rubric: Array<{ name: string } & GeminiDirectLabSummary>
  by_judge: Array<{ name: string } & GeminiDirectLabSummary>
}

const BINS = ['0-10', '10-20', '20-30', '30-40', '40-50', '50-60', '60-70', '70-80', '80-90', '90-100']

export const GEMINI_DIRECT_RUBRICS: GeminiDirectRubric[] = getVenturePitchReviewRubrics()

export const GEMINI_DIRECT_JUDGES: GeminiDirectJudge[] = [
  {
    id: 'LIVE_EARLY_VISION',
    name: 'Maya',
    role: 'Early-Stage Vision Investor',
    title: 'Seed Investor',
    expertise: 'AI, consumer, early-stage products, founder insight',
    personality: 'Visionary, creative, aggressive, willing to accept early incompleteness when upside is credible',
    strategy: 'Pre-seed and seed bets where differentiated insight and founder-market fit can outweigh incomplete traction.',
  },
  {
    id: 'LIVE_FINANCIAL_RISK',
    name: 'Daniel',
    role: 'Financial Risk Reviewer',
    title: 'Investment Committee Member',
    expertise: 'Financial model quality, business model, pricing, unit economics',
    personality: 'Risk-averse, methodical, conservative, skeptical of unsupported market and monetization claims',
    strategy: 'Rejects unclear monetization, weak financial logic, unsupported market sizing, and missing traction evidence.',
  },
  {
    id: 'LIVE_TECHNICAL_DILIGENCE',
    name: 'Priya',
    role: 'Technical Diligence Partner',
    title: 'Technical Partner',
    expertise: 'AI, infrastructure, R&D, technical defensibility, product feasibility',
    personality: 'Technical, scientific, precise, methodical',
    strategy: 'Invests when product claims are technically plausible, defensible, and executable by the team.',
  },
  {
    id: 'LIVE_DESIGN_STORY',
    name: 'Elena',
    role: 'Design Story Operator',
    title: 'Operating Partner',
    expertise: 'Pitch clarity, customer storytelling, design quality, user experience',
    personality: 'Creative, operator-minded, direct, customer-empathetic',
    strategy: 'Looks for clear customer pain, sharp narrative, usable product explanation, and credible execution sequence.',
  },
  {
    id: 'LIVE_MARKET_ADOPTION',
    name: 'Marcus',
    role: 'Market Adoption Reviewer',
    title: 'GTM Partner',
    expertise: 'Customer adoption, distribution, sales motion, partnerships, market entry',
    personality: 'Practical, adoption-focused, skeptical of hand-wavy growth claims',
    strategy: 'Invests when the deck shows specific users, repeatable channels, willingness to pay, and a credible path to scale.',
  },
  {
    id: 'LIVE_PRODUCT_GROWTH',
    name: 'Nora',
    role: 'Product-Led Growth Reviewer',
    title: 'Growth Partner',
    expertise: 'Product adoption loops, activation, retention, onboarding, PLG metrics',
    personality: 'Experiment-driven, user-focused, optimistic when product usage signals are specific',
    strategy: 'Rewards clear product value, usage proof, activation loops, and credible paths from early users to scalable growth.',
  },
  {
    id: 'LIVE_ENTERPRISE_SALES',
    name: 'Isaac',
    role: 'Enterprise Sales Operator',
    title: 'Revenue Partner',
    expertise: 'Enterprise sales, procurement, pilots, pipeline quality, sales cycle risk',
    personality: 'Commercial, pragmatic, detail-oriented, skeptical of vague pipeline claims',
    strategy: 'Looks for buyer clarity, concrete sales process, pilot conversion evidence, and realistic revenue timing.',
  },
  {
    id: 'LIVE_IMPACT_MISSION',
    name: 'Sofia',
    role: 'Impact & Mission Reviewer',
    title: 'Impact Investor',
    expertise: 'Climate, education, healthcare access, social impact, stakeholder value',
    personality: 'Mission-driven, patient, evidence-aware, willing to reward strong problem urgency',
    strategy: 'Values meaningful outcomes, urgency, stakeholder trust, measurable impact, and ethical execution plans.',
  },
  {
    id: 'LIVE_FOUNDER_RESILIENCE',
    name: 'Omar',
    role: 'Founder Resilience Reviewer',
    title: 'Former Founder / Operator',
    expertise: 'Founder-market fit, team grit, operating cadence, hiring, execution under uncertainty',
    personality: 'Operator-minded, empathetic but direct, tolerant of early messiness when execution signals are real',
    strategy: 'Invests when founders show speed, learning, domain insight, resilience, and credible next milestones.',
  },
  {
    id: 'LIVE_DATA_METRICS',
    name: 'Lina',
    role: 'Data & Metrics Reviewer',
    title: 'Analytics Partner',
    expertise: 'Metrics quality, experiment design, dashboards, cohort data, evidence integrity',
    personality: 'Quantitative, precise, skeptical of vanity metrics, generous toward clean measurable proof',
    strategy: 'Rewards specific numbers, denominators, time windows, retention/usage quality, and honest measurement discipline.',
  },
]

const DEFAULT_GEMINI_DIRECT_MODEL = 'gemini-3.7-flash'

function getGeminiApiKey() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured')
  return apiKey
}

function normalizeGeminiModel(model: string) {
  const normalized = model.trim().toLowerCase()
  if (!normalized) return DEFAULT_GEMINI_DIRECT_MODEL

  const aliases: Record<string, string> = {
    'gemini-3.0-flash': 'gemini-3-flash-preview',
    'gemini-3-flash': 'gemini-3-flash-preview',
    'gemini 3.0 flash': 'gemini-3-flash-preview',
    'gemini 3 flash': 'gemini-3-flash-preview',
    'gemini 3.7 flash': 'gemini-3.7-flash',
  }

  return aliases[normalized] || model.trim()
}

export function resolveGeminiDirectModel() {
  return normalizeGeminiModel(
    process.env.EVALUATION_AGENT_DIRECT_PDF_MODEL ||
    process.env.GEMINI_PDF_BAKEOFF_MODEL ||
    process.env.EVALUATION_AGENT_VISION_MODEL ||
    DEFAULT_GEMINI_DIRECT_MODEL
  )
}

function normalizeRunMode(value: unknown): GeminiDirectRunMode {
  return value === 'full' ? 'full' : 'fast'
}

function normalizePromptVariant(value: unknown): GeminiDirectPromptVariant {
  return GEMINI_DIRECT_PROMPT_VARIANTS.some((variant) => variant.id === value)
    ? value as GeminiDirectPromptVariant
    : 'p3_structured'
}

function generationConfigForModel(input: {
  model: string
  responseSchema?: unknown
  temperature?: number
  maxOutputTokens: number
}) {
  const omitLegacySampling = /^gemini-(?:3\.5|3\.6|3\.7)(?:-|$)/i.test(input.model)
  return {
    responseMimeType: 'application/json',
    responseSchema: input.responseSchema,
    ...(!omitLegacySampling && typeof input.temperature === 'number'
      ? { temperature: input.temperature }
      : {}),
    maxOutputTokens: input.maxOutputTokens,
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function requestedConcurrency(value: string | undefined, totalItems: number) {
  if (totalItems <= 0) return 1
  if (!value?.trim()) return totalItems
  const normalized = value.trim().toLowerCase()
  if (['all', 'full', 'unlimited'].includes(normalized)) return totalItems
  const configured = Number(normalized)
  if (!Number.isFinite(configured)) return totalItems
  return Math.max(1, Math.min(totalItems, Math.floor(configured)))
}

function directLabConcurrency(totalItems: number) {
  return requestedConcurrency(process.env.GEMINI_DIRECT_LAB_CONCURRENCY, totalItems)
}

function directLabFallbackConcurrency(totalItems: number) {
  return requestedConcurrency(process.env.GEMINI_DIRECT_LAB_FALLBACK_CONCURRENCY, totalItems)
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let nextIndex = 0

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex
      nextIndex += 1
      results[currentIndex] = await mapper(items[currentIndex], currentIndex)
    }
  })

  await Promise.all(workers)
  return results
}

function classifyError(error: unknown) {
  const status = Number((error as { status?: number; response?: { status?: number } } | null)?.status || (error as { response?: { status?: number } } | null)?.response?.status || 0)
  const message = error instanceof Error ? error.message : String(error)
  const lower = message.toLowerCase()
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('quota')) {
    return { kind: 'rate_limit', retryable: true, waitMs: 60000, status, message }
  }
  if ([500, 502, 503, 504].includes(status) || lower.includes('timeout') || lower.includes('temporarily') || lower.includes('fetch failed')) {
    return { kind: 'transient_provider', retryable: true, waitMs: 30000, status, message }
  }
  return { kind: 'unknown', retryable: false, waitMs: 10000, status, message }
}

async function withRetries<T>(label: string, fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await fn()
    } catch (error) {
      const classified = classifyError(error)
      if (classified.retryable && attempt < 3) {
        console.warn(`[gemini-direct-pdf-lab] ${label}: ${classified.kind} attempt ${attempt}/3; waiting ${Math.round(classified.waitMs / 1000)}s`)
        await sleep(classified.waitMs)
        continue
      }
      throw new Error(`${classified.kind}: ${classified.message}`)
    }
  }
  throw new Error(`${label}: failed after retries`)
}

function firstBalancedJsonObject(text: string) {
  const start = text.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inString = false
  let escaped = false

  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      inString = !inString
      continue
    }
    if (inString) continue
    if (char === '{') depth += 1
    if (char === '}') depth -= 1
    if (depth === 0) return text.slice(start, index + 1)
  }

  return null
}

function extractJson(text: string): unknown {
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
    if (fenced?.[1]) return JSON.parse(fenced[1].trim())
    const balanced = firstBalancedJsonObject(trimmed)
    if (!balanced) throw new Error('No JSON object found')
    return JSON.parse(balanced)
  }
}

async function repairJsonWithGemini(input: {
  model: string
  brokenJson: string
  parseError: string
}): Promise<{ parsed: unknown; repaired: boolean }> {
  const apiKey = getGeminiApiKey()
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${input.model}:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [{
          text: [
            'Repair the following malformed JSON into strictly valid JSON.',
            'Do not add facts, remove facts, rewrite reasoning, or wrap it in markdown.',
            `Parser error: ${input.parseError}`,
            'Malformed JSON:',
            input.brokenJson,
          ].join('\n\n'),
        }],
      }],
      generationConfig: {
        ...generationConfigForModel({
          model: input.model,
          temperature: 0,
          maxOutputTokens: 4096,
        }),
      },
    }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(`${response.status} ${JSON.stringify(payload)}`)
    ;(error as Error & { status?: number }).status = response.status
    throw error
  }
  const text = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> } | null)
    ?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim()
  if (!text) throw new Error('Gemini repair returned empty response')
  return { parsed: extractJson(text), repaired: true }
}

async function parseOrRepairJson(input: { model: string; text: string; label: string }): Promise<{ parsed: unknown; repaired: boolean }> {
  try {
    return { parsed: extractJson(input.text), repaired: false }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes('No JSON object found')) {
      console.warn(`[gemini-direct-pdf-lab] ${input.label}: JSON parse failed; no JSON object found`)
      throw error
    }
    console.warn(`[gemini-direct-pdf-lab] ${input.label}: JSON parse failed; trying repair (${message})`)
    return withRetries(`${input.label} JSON repair`, () =>
      repairJsonWithGemini({
        model: input.model,
        brokenJson: input.text.slice(0, 12000),
        parseError: message,
      })
    )
  }
}

async function uploadGeminiFile(fileBytes: Uint8Array, displayName: string, mimeType: string) {
  const apiKey = getGeminiApiKey()
  const boundary = `----GeminiBoundary${Date.now()}${Math.random().toString(16).slice(2)}`
  const metadata = JSON.stringify({ file: { display_name: displayName } })
  const encoder = new TextEncoder()
  const preamble = encoder.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`)
  const postamble = encoder.encode(`\r\n--${boundary}--`)
  const body = new Uint8Array(preamble.length + fileBytes.length + postamble.length)
  body.set(preamble, 0)
  body.set(fileBytes, preamble.length)
  body.set(postamble, preamble.length + fileBytes.length)

  const response = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
      'X-Goog-Upload-Protocol': 'multipart',
    },
    body,
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(`${response.status} ${JSON.stringify(payload)}`)
    ;(error as Error & { status?: number }).status = response.status
    throw error
  }
  const file = (payload as { file?: { uri?: string; name?: string; state?: string } } | null)?.file
  if (!file?.uri || !file?.name) throw new Error('Gemini file upload returned no file reference')
  return { uri: file.uri, name: file.name, state: file.state || 'PROCESSING' }
}

async function waitForGeminiFile(fileName: string) {
  const apiKey = getGeminiApiKey()
  const delays = [1000, 2000, 3000, 3000, 5000, 5000, 8000, 8000]
  for (const delay of delays) {
    await sleep(delay)
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`)
    if (!response.ok) continue
    const payload = (await response.json().catch(() => null)) as { state?: string } | null
    if (payload?.state === 'ACTIVE') return
    if (payload?.state === 'FAILED') throw new Error('Gemini file processing failed')
  }
  throw new Error('Gemini file processing timed out')
}

async function deleteGeminiFile(fileName: string) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return
  await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`, { method: 'DELETE' }).catch(() => undefined)
}

function criteriaText(rubric: GeminiDirectRubric) {
  return rubric.criteria.map((criterion) =>
    `- ${criterion.id}: ${criterion.name}, weight ${criterion.weight}. ${criterion.description}`
  ).join('\n')
}

function judgeDisplayName(judge: GeminiDirectJudge) {
  return `${judge.name} (${judge.role})`
}

function scoreFields(rubric: GeminiDirectRubric) {
  return rubric.criteria.map((criterion) => `"${criterion.id}": number`).join(', ')
}

function reviewMethodInstructions(variant: GeminiDirectPromptVariant) {
  if (variant === 'p1_plain') {
    return 'Review the PDF pitch deck and score only what is present in the file.'
  }
  if (variant === 'p2_anchored') {
    return 'Review the PDF pitch deck. Apply the score anchors consistently and score missing or unsupported evidence low.'
  }
  if (variant === 'p4_evidence_first') {
    return [
      'Review the original PDF as a visual artifact, not only as extracted text.',
      'For each rubric, first identify the visible evidence and the important missing evidence; only then assign the score.',
      'Use text, charts, screenshots, diagrams, hierarchy, and slide sequence when they affect the judgment.',
    ].join('\n')
  }
  if (variant === 'p5_engineered') {
    return [
      'Review the original PDF as a visual artifact, not only as extracted text.',
      'Use this internal sequence for every rubric: inventory visible evidence; distinguish claims from demonstrated evidence; identify missing evidence; assign the score; verify that the reasoning and recommendation agree with the score.',
      'Use text, charts, screenshots, diagrams, hierarchy, and slide sequence. Never infer facts that are not visible in the file.',
    ].join('\n')
  }
  return 'You are seeing the original PDF pitch deck. Evaluate the real artifact, not only text. Use visible slide evidence, charts, design, product screenshots, diagrams, layout hierarchy, and sequencing.'
}

export function directGeminiReviewPrompt(input: {
  fileName: string
  rubric: GeminiDirectRubric
  judge: GeminiDirectJudge
  promptVariant: GeminiDirectPromptVariant
  guidancePrompt?: string
}) {
  const { fileName, judge, rubric, promptVariant } = input
  const guidance = input.guidancePrompt?.trim()
  return `You are ${judge.name}, a ${judge.role}.

Judge profile:
- Visible report name: ${judgeDisplayName(judge)}
- Job title: ${judge.title}
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Investment strategy / scoring bar: ${judge.strategy}

${promptVariant === 'p3_structured'
    ? 'You are seeing the original PDF pitch deck. Evaluate the real artifact, not only text. Use visible slide evidence, charts, design, product screenshots, diagrams, layout hierarchy, and sequencing.'
    : reviewMethodInstructions(promptVariant)}

${guidance ? `Profile-wide evaluation guidance:\n${guidance}\n` : ''}
Rubric: ${rubric.name}
Purpose: ${rubric.purpose}
Criteria:
${criteriaText(rubric)}

Scoring scale:
- 1-2: unusable / absent / incoherent evidence
- 3-4: weak evidence
- 5: average early-stage deck evidence
- 6: above average
- 7: strong
- 8: very strong; top-quartile evidence for this rubric
- 9: standout; top-decile evidence
- 10: exceptional

Return JSON only:
{
  "scores": { ${scoreFields(rubric)} },
  "overall_visual_grounding": "what you saw visually that affected the review",
  "criterion_reasoning": {
    "criterion_id": "one sentence with specific visible evidence"
  },
  "slide_references": [
    {"slide_number": number, "reason": "specific visual/text/chart evidence used"}
  ],
  "judge_specific_take": "what this judge uniquely cares about here",
  "recommendation": "yes|borderline|no"
}

Rules:
- Scores are 1-10 and may use one decimal.
- Return a numeric score for every criterion. If evidence is absent, score it low instead of omitting it.
- Use the full scale.
- Do not invent facts.
- Cite visual evidence when it affects the score.
- Keep each text field concise: one sentence, no more than 160 characters.
- Return at most 2 slide references.
File name: ${fileName}`
}

function allCriterionIds(rubrics: GeminiDirectRubric[]) {
  return [...new Set(rubrics.flatMap((rubric) => rubric.criteria.map((criterion) => criterion.id)))]
}

function scoreSchemaProperties(rubrics: GeminiDirectRubric[]) {
  return Object.fromEntries(allCriterionIds(rubrics).map((criterionId) => [criterionId, { type: 'NUMBER' }]))
}

function textSchemaProperties(rubrics: GeminiDirectRubric[]) {
  return Object.fromEntries(allCriterionIds(rubrics).map((criterionId) => [criterionId, { type: 'STRING' }]))
}

function judgeBatchResponseSchema(rubrics: GeminiDirectRubric[]) {
  return {
    type: 'OBJECT',
    properties: {
      rubric_reviews: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            rubric_id: { type: 'STRING' },
            scores: {
              type: 'OBJECT',
              properties: scoreSchemaProperties(rubrics),
            },
            overall_visual_grounding: { type: 'STRING' },
            criterion_reasoning: {
              type: 'OBJECT',
              properties: textSchemaProperties(rubrics),
            },
            slide_references: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  slide_number: { type: 'STRING' },
                  reason: { type: 'STRING' },
                },
              },
            },
            judge_specific_take: { type: 'STRING' },
            recommendation: { type: 'STRING' },
          },
          required: [
            'rubric_id',
            'scores',
            'overall_visual_grounding',
            'criterion_reasoning',
            'slide_references',
            'judge_specific_take',
            'recommendation',
          ],
        },
      },
    },
    required: ['rubric_reviews'],
  }
}

function shortTextArraySchema() {
  return {
    type: 'ARRAY',
    items: { type: 'STRING' },
  }
}

function fastJudgeBatchResponseSchema() {
  return {
    type: 'OBJECT',
    properties: {
      rubric_reviews: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            rubric_id: { type: 'STRING' },
            overall_score_0_100: { type: 'NUMBER' },
            recommendation: { type: 'STRING' },
            strengths: shortTextArraySchema(),
            concerns: shortTextArraySchema(),
            recommendations: shortTextArraySchema(),
            judge_specific_take: { type: 'STRING' },
          },
          required: [
            'rubric_id',
            'overall_score_0_100',
            'recommendation',
            'strengths',
            'concerns',
            'recommendations',
            'judge_specific_take',
          ],
        },
      },
    },
    required: ['rubric_reviews'],
  }
}

function singleRubricResponseSchema(rubric: GeminiDirectRubric) {
  const criterionIds = rubric.criteria.map((criterion) => criterion.id)
  return {
    type: 'OBJECT',
    properties: {
      scores: {
        type: 'OBJECT',
        properties: Object.fromEntries(criterionIds.map((criterionId) => [criterionId, { type: 'NUMBER' }])),
        required: criterionIds,
      },
      overall_visual_grounding: { type: 'STRING' },
      criterion_reasoning: {
        type: 'OBJECT',
        properties: Object.fromEntries(criterionIds.map((criterionId) => [criterionId, { type: 'STRING' }])),
        required: criterionIds,
      },
      slide_references: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            slide_number: { type: 'STRING' },
            reason: { type: 'STRING' },
          },
        },
      },
      judge_specific_take: { type: 'STRING' },
      recommendation: { type: 'STRING' },
    },
    required: [
      'scores',
      'overall_visual_grounding',
      'criterion_reasoning',
      'slide_references',
      'judge_specific_take',
      'recommendation',
    ],
  }
}

function rubricsText(rubrics: GeminiDirectRubric[]) {
  return rubrics.map((rubric) => [
    `Rubric id: ${rubric.id}`,
    `Rubric name: ${rubric.name}`,
    `Purpose: ${rubric.purpose}`,
    'Criteria:',
    criteriaText(rubric),
  ].join('\n')).join('\n\n')
}

function directGeminiJudgeBatchPrompt(input: {
  fileName: string
  rubrics: GeminiDirectRubric[]
  judge: GeminiDirectJudge
  promptVariant: GeminiDirectPromptVariant
}) {
  const { fileName, judge, rubrics, promptVariant } = input
  return `You are ${judge.name}, a ${judge.role}.

Judge profile:
- Visible report name: ${judgeDisplayName(judge)}
- Job title: ${judge.title}
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Investment strategy / scoring bar: ${judge.strategy}

${promptVariant === 'p3_structured'
    ? 'You are seeing the original PDF pitch deck once. Evaluate the real artifact, not only text. Use visible slide evidence, charts, design, product screenshots, diagrams, layout hierarchy, and sequencing.'
    : reviewMethodInstructions(promptVariant)}

Review the deck separately for each selected rubric, but keep the same judge personality and investment strategy across all rubric reviews.

Selected rubrics:
${rubricsText(rubrics)}

Scoring scale:
- 1-2: unusable / absent / incoherent evidence
- 3-4: weak evidence
- 5: average early-stage deck evidence
- 6: above average
- 7: strong
- 8: very strong; top-quartile evidence for this rubric
- 9: standout; top-decile evidence
- 10: exceptional

Return JSON only:
{
  "rubric_reviews": [
    {
      "rubric_id": "one selected rubric id",
      "scores": { "criterion_id": number },
      "overall_visual_grounding": "what you saw visually that affected this rubric review",
      "criterion_reasoning": {
        "criterion_id": "one sentence with specific visible evidence"
      },
      "slide_references": [
        {"slide_number": "number or label", "reason": "specific visual/text/chart evidence used"}
      ],
      "judge_specific_take": "what this judge uniquely cares about for this rubric",
      "recommendation": "yes|borderline|no"
    }
  ]
}

Rules:
- Return exactly one rubric_reviews item for every selected rubric id.
- Scores are 1-10 and may use one decimal.
- Return a numeric score for every criterion in every selected rubric. If evidence is absent, score it low instead of omitting it.
- Use the full scale when evidence deserves it.
- Do not invent facts.
- Cite visual evidence when it affects the score.
- Do not include markdown.
- Keep each text field concise: one sentence, no more than 160 characters.
- Return at most 2 slide references per rubric.
File name: ${fileName}`
}

export function directGeminiFastJudgeBatchPrompt(input: {
  fileName: string
  rubrics: GeminiDirectRubric[]
  judge: GeminiDirectJudge
  promptVariant: GeminiDirectPromptVariant
  guidancePrompt?: string
}) {
  const { fileName, judge, rubrics, promptVariant } = input
  const guidance = input.guidancePrompt?.trim()
  const scoreGuidance = promptVariant === 'p1_plain'
    ? 'Score each selected rubric from 0 to 100 using only the PDF.'
    : promptVariant === 'p2_anchored'
      ? `Scoring scale:
- 0-49: weak
- 50-69: average / mixed
- 70-79: strong
- 80-89: very strong
- 90-100: exceptional

Score missing or unsupported evidence low.`
      : `Scoring scale:
- 0-49: weak
- 50-69: average / mixed
- 70-79: strong
- 80-89: very strong
- 90-100: exceptional`
  const finalChecks = promptVariant === 'p5_engineered'
    ? '\n- Before responding, silently verify that every score is supported by visible evidence and agrees with its recommendation.'
    : ''
  return `You are ${judge.name}, a ${judge.role}.

Judge profile:
- Visible report name: ${judgeDisplayName(judge)}
- Job title: ${judge.title}
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Investment strategy / scoring bar: ${judge.strategy}

${promptVariant === 'p3_structured'
    ? 'You are seeing the original PDF pitch deck. Evaluate the real artifact, including visible text, visuals, charts, screenshots, diagrams, hierarchy, and design quality.'
    : reviewMethodInstructions(promptVariant)}

${guidance ? `Profile-wide evaluation guidance:\n${guidance}\n` : ''}
FAST MODE:
Return only the minimum data needed for the product's fast report. Do not return subcriterion scores, long evidence, criterion reasoning, or detailed slide notes.

Selected rubric scores to return:
${rubrics.map((rubric) => `- ${rubric.id}: ${rubric.name}. ${rubric.purpose}`).join('\n')}

${scoreGuidance}

Return JSON only:
{
  "rubric_reviews": [
    {
      "rubric_id": "one selected rubric id",
      "overall_score_0_100": number,
      "recommendation": "yes|borderline|no",
      "strengths": ["one short strength"],
      "concerns": ["one short concern"],
      "recommendations": ["one short action"],
      "judge_specific_take": "one short sentence explaining how this judge saw this rubric"
    }
  ]
}

Rules:
- Return exactly one rubric_reviews item for every selected rubric id.
- Every overall_score_0_100 must be numeric from 0 to 100.
- Use the full 0-100 range when evidence deserves it.
- Keep each array to one item.
- Keep each text field under 140 characters.
- Do not include markdown.
- Do not invent facts.${finalChecks}
File name: ${fileName}`
}

function forceJsonRetryPrompt(originalPrompt: string) {
  return [
    originalPrompt,
    'Your previous answer could not be parsed.',
    'Return only one raw JSON object. The first character must be "{" and the last character must be "}".',
    'Do not include markdown, apologies, commentary, headings, or code fences.',
    'Do not omit required numeric score fields.',
  ].join('\n\n')
}

function shouldRetryJsonGeneration(message: string) {
  const lower = message.toLowerCase()
  return (
    lower.includes('no json object found') ||
    lower.includes('json parse') ||
    lower.includes('unexpected token') ||
    lower.includes('unterminated') ||
    lower.includes('bad control character')
  )
}

async function callGeminiWithFile(input: {
  model: string
  fileUri: string
  mimeType: string
  prompt: string
  label: string
  responseSchema?: unknown
  maxOutputTokens?: number
  temperature?: number
}) {
  const apiKey = getGeminiApiKey()
  let prompt = input.prompt
  let responseSchema = input.responseSchema
  let maxOutputTokens = input.maxOutputTokens || 4096
  let temperature = input.temperature ?? 0.2

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const label = attempt === 1 ? input.label : `${input.label} JSON retry`
    try {
      return await withOpikSpan({
        name: 'evaluation.llm.gemini_direct_file',
        type: 'llm',
        provider: 'gemini',
        model: input.model,
        input: {
          label,
          prompt,
          mime_type: input.mimeType,
          has_response_schema: Boolean(responseSchema),
          temperature,
          max_output_tokens: maxOutputTokens,
        },
        metadata: {
          label,
          attempt,
          mime_type: input.mimeType,
          has_response_schema: Boolean(responseSchema),
        },
        output: (parsed) => ({
          label,
          repaired: parsed.repaired,
          parsed: parsed.parsed,
        }),
      }, () => withRetries(label, async () => {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${input.model}:generateContent?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { file_data: { mime_type: input.mimeType, file_uri: input.fileUri } },
                { text: prompt },
              ],
            }],
            generationConfig: generationConfigForModel({
              model: input.model,
              responseSchema,
              temperature,
              maxOutputTokens,
            }),
          }),
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok) {
          const error = new Error(`${response.status} ${JSON.stringify(payload)}`)
          ;(error as Error & { status?: number }).status = response.status
          throw error
        }
        const candidate = (payload as { candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }> } | null)
          ?.candidates?.[0]
        const text = candidate?.content?.parts
          ?.map((part) => part.text || '')
          .join('')
          .trim()
        if (!text) throw new Error(`Gemini returned empty response${candidate?.finishReason ? ` (${candidate.finishReason})` : ''}`)
        return parseOrRepairJson({ model: input.model, text, label })
      }))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (attempt < 2 && shouldRetryJsonGeneration(message)) {
        console.warn(`[gemini-direct-pdf-lab] ${input.label}: retrying Gemini generation with stricter JSON instructions`)
        prompt = forceJsonRetryPrompt(input.prompt)
        responseSchema = undefined
        temperature = 0
        maxOutputTokens = Math.max(maxOutputTokens, 6144)
        continue
      }
      throw error
    }
  }

  throw new Error(`${input.label}: failed to generate parseable JSON`)
}

async function callGeminiJudgeBatchWithFile(input: {
  model: string
  fileUri: string
  mimeType: string
  fileName: string
  judge: GeminiDirectJudge
  rubrics: GeminiDirectRubric[]
  promptVariant: GeminiDirectPromptVariant
}) {
  const prompt = directGeminiJudgeBatchPrompt({
    fileName: input.fileName,
    judge: input.judge,
    rubrics: input.rubrics,
    promptVariant: input.promptVariant,
  })
  const label = `judge batch ${input.judge.id}`
  try {
    return await callGeminiWithFile({
      model: input.model,
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      prompt,
      label,
      responseSchema: judgeBatchResponseSchema(input.rubrics),
      maxOutputTokens: Math.max(8192, input.rubrics.length * 2200),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message.includes('400') && !message.toLowerCase().includes('responseschema')) throw error
    console.warn(`[gemini-direct-pdf-lab] ${label}: schema constrained response failed; retrying without responseSchema`)
    return callGeminiWithFile({
      model: input.model,
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      prompt,
      label: `${label} without schema`,
      maxOutputTokens: Math.max(8192, input.rubrics.length * 2200),
    })
  }
}

async function callGeminiFastJudgeBatchWithFile(input: {
  model: string
  fileUri: string
  mimeType: string
  fileName: string
  judge: GeminiDirectJudge
  rubrics: GeminiDirectRubric[]
  promptVariant: GeminiDirectPromptVariant
}) {
  const prompt = directGeminiFastJudgeBatchPrompt({
    fileName: input.fileName,
    judge: input.judge,
    rubrics: input.rubrics,
    promptVariant: input.promptVariant,
  })
  const label = `fast judge batch ${input.judge.id}`
  try {
    return await callGeminiWithFile({
      model: input.model,
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      prompt,
      label,
      responseSchema: fastJudgeBatchResponseSchema(),
      maxOutputTokens: Math.max(2200, input.rubrics.length * 420),
      temperature: 0.15,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message.includes('400') && !message.toLowerCase().includes('responseschema')) throw error
    console.warn(`[gemini-direct-pdf-lab] ${label}: schema constrained response failed; retrying without responseSchema`)
    return callGeminiWithFile({
      model: input.model,
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      prompt,
      label: `${label} without schema`,
      maxOutputTokens: Math.max(2600, input.rubrics.length * 520),
      temperature: 0,
    })
  }
}

async function callGeminiRubricCellWithFile(input: {
  model: string
  fileUri: string
  mimeType: string
  fileName: string
  judge: GeminiDirectJudge
  rubric: GeminiDirectRubric
  promptVariant: GeminiDirectPromptVariant
  labelSuffix?: string
}) {
  const label = `${input.rubric.id} ${input.judge.id} ${input.labelSuffix || 'full cell'}`
  try {
    return await callGeminiWithFile({
      model: input.model,
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      prompt: directGeminiReviewPrompt({
        fileName: input.fileName,
        rubric: input.rubric,
        judge: input.judge,
        promptVariant: input.promptVariant,
      }),
      label,
      responseSchema: singleRubricResponseSchema(input.rubric),
      maxOutputTokens: 2600,
      temperature: 0.15,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message.includes('400') && !message.toLowerCase().includes('responseschema')) throw error
    console.warn(`[gemini-direct-pdf-lab] ${label}: schema constrained response failed; retrying without responseSchema`)
    return callGeminiWithFile({
      model: input.model,
      fileUri: input.fileUri,
      mimeType: input.mimeType,
      prompt: directGeminiReviewPrompt({
        fileName: input.fileName,
        rubric: input.rubric,
        judge: input.judge,
        promptVariant: input.promptVariant,
      }),
      label: `${label} without schema`,
      maxOutputTokens: 3200,
      temperature: 0,
    })
  }
}

function clampScore(value: unknown) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.max(1, Math.min(10, Number(number.toFixed(1))))
}

function clampOverall100(value: unknown) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.max(0, Math.min(100, Number(number.toFixed(1))))
}

function shortStringArray(value: unknown) {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 3)
  }
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

function weightedOverall(scores: Record<string, unknown> | undefined, rubric: GeminiDirectRubric) {
  let total = 0
  let weight = 0
  for (const criterion of rubric.criteria) {
    const score = clampScore(scores?.[criterion.id])
    if (score === null) continue
    total += score * criterion.weight
    weight += criterion.weight
  }
  if (!weight) return null
  return Number(((total / weight) * 10).toFixed(1))
}

export function buildRow(input: {
  fileName: string
  rubric: GeminiDirectRubric
  judge: GeminiDirectJudge
  runMode: GeminiDirectRunMode
  raw?: unknown
  repaired?: boolean
  error?: unknown
}): GeminiDirectReviewRow {
  const { fileName, judge, rubric } = input
  if (input.error) {
    return {
      file: fileName,
      rubric_id: rubric.id,
      rubric_name: rubric.name,
      judge_id: judge.id,
      judge_name: judgeDisplayName(judge),
      run_mode: input.runMode,
      error: input.error instanceof Error ? input.error.message : String(input.error),
    }
  }
  const raw = input.raw as {
    overall_score_0_100?: unknown
    overall_score?: unknown
    scores?: Record<string, unknown>
    strengths?: unknown
    concerns?: unknown
    recommendations?: unknown
    overall_visual_grounding?: string
    criterion_reasoning?: Record<string, string>
    slide_references?: Array<{ slide_number?: number | string; reason?: string }>
    judge_specific_take?: string
    recommendation?: string
  } | null
  const scores = input.runMode === 'full'
    ? Object.fromEntries(rubric.criteria.map((criterion) => [
      criterion.id,
      clampScore(raw?.scores?.[criterion.id]),
    ]))
    : undefined
  const directOverall = clampOverall100(raw?.overall_score_0_100 ?? raw?.overall_score)
  const derivedOverall = scores ? weightedOverall(scores, rubric) : null
  const strengths = shortStringArray(raw?.strengths)
  const concerns = shortStringArray(raw?.concerns)
  const recommendations = shortStringArray(raw?.recommendations)
  return {
    file: fileName,
    rubric_id: rubric.id,
    rubric_name: rubric.name,
    judge_id: judge.id,
    judge_name: judgeDisplayName(judge),
    run_mode: input.runMode,
    overall_score: directOverall ?? derivedOverall ?? undefined,
    scores,
    strengths,
    concerns,
    recommendations,
    overall_visual_grounding: raw?.overall_visual_grounding || '',
    criterion_reasoning: raw?.criterion_reasoning || {},
    slide_references: Array.isArray(raw?.slide_references) ? raw.slide_references : [],
    judge_specific_take: raw?.judge_specific_take || '',
    recommendation: raw?.recommendation || '',
    repaired_json: Boolean(input.repaired),
    error: null,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeRubricId(value: unknown, rubrics: GeminiDirectRubric[]) {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  const rubric = rubrics.find((candidate) =>
    candidate.id.toLowerCase() === normalized ||
    candidate.name.toLowerCase() === normalized
  )
  return rubric?.id || null
}

export function extractRubricReviewMap(parsed: unknown, rubrics: GeminiDirectRubric[]) {
  const reviewsByRubric = new Map<string, unknown>()
  const candidates: unknown[] = []

  if (Array.isArray(parsed)) {
    candidates.push(...parsed)
  } else if (isRecord(parsed)) {
    const arrayValue = parsed.rubric_reviews || parsed.reviews || parsed.rubrics
    if (Array.isArray(arrayValue)) candidates.push(...arrayValue)

    for (const rubric of rubrics) {
      const directReview = parsed[rubric.id]
      if (isRecord(directReview)) {
        candidates.push({ ...directReview, rubric_id: rubric.id })
      }
    }
  }

  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue
    const rubricId = normalizeRubricId(
      candidate.rubric_id || candidate.rubricId || candidate.id || candidate.rubric || candidate.rubric_name,
      rubrics
    )
    if (rubricId && !reviewsByRubric.has(rubricId)) reviewsByRubric.set(rubricId, candidate)
  }

  return reviewsByRubric
}

export function unwrapSingleRubricReview(parsed: unknown, rubric: GeminiDirectRubric) {
  const reviewsByRubric = extractRubricReviewMap(parsed, [rubric])
  return reviewsByRubric.get(rubric.id) || parsed
}

export function rowCompletenessIssues(row: GeminiDirectReviewRow, rubric: GeminiDirectRubric) {
  const issues: string[] = []
  if (row.error) issues.push(row.error)
  if (typeof row.overall_score !== 'number') issues.push('missing overall score')

  if (row.run_mode === 'fast') {
    if (!row.strengths?.length) issues.push('missing fast strengths')
    if (!row.concerns?.length) issues.push('missing fast concerns')
    if (!row.recommendations?.length) issues.push('missing fast recommendations')
    return issues
  }

  const missingScores = rubric.criteria
    .filter((criterion) => typeof row.scores?.[criterion.id] !== 'number')
    .map((criterion) => criterion.id)
  if (missingScores.length) issues.push(`missing criterion scores: ${missingScores.join(', ')}`)

  return issues
}

function median(values: number[]) {
  if (!values.length) return null
  const sorted = [...values].sort((left, right) => left - right)
  const midpoint = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[midpoint] : (sorted[midpoint - 1] + sorted[midpoint]) / 2
}

function stddev(values: number[]) {
  if (!values.length) return 0
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  return Math.sqrt(variance)
}

function histogram(values: number[]) {
  const bins = Object.fromEntries(BINS.map((bin) => [bin, 0]))
  for (const value of values) {
    const index = Math.min(9, Math.floor(Math.max(0, Math.min(100, Number(value))) / 10))
    bins[BINS[index]] += 1
  }
  return bins
}

function panelStats(rows: GeminiDirectReviewRow[]) {
  const groups = new Map<string, GeminiDirectReviewRow[]>()
  for (const row of rows) {
    if (row.error || typeof row.overall_score !== 'number') continue
    const key = `${row.file}::${row.rubric_id}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)?.push(row)
  }
  const stats: Array<{ range: number; unique_rounded_scores: number }> = []
  for (const groupRows of groups.values()) {
    const values = groupRows.map((row) => row.overall_score as number)
    const rounded = new Set(values.map((value) => Math.round(value / 5) * 5))
    stats.push({
      range: Number((Math.max(...values) - Math.min(...values)).toFixed(1)),
      unique_rounded_scores: rounded.size,
    })
  }
  return stats
}

export function summarizeGeminiDirectRows(rows: GeminiDirectReviewRow[]): GeminiDirectLabSummary {
  const valid = rows.filter((row) => !row.error && typeof row.overall_score === 'number')
  const values = valid.map((row) => row.overall_score as number)
  const hist = histogram(values)
  const panels = panelStats(rows)
  return {
    valid_count: valid.length,
    error_count: rows.length - valid.length,
    mean: values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)) : 0,
    median: values.length ? Number((median(values) as number).toFixed(1)) : null,
    min: values.length ? Number(Math.min(...values).toFixed(1)) : null,
    max: values.length ? Number(Math.max(...values).toFixed(1)) : null,
    stddev: Number(stddev(values).toFixed(1)),
    pct_ge_70: values.length ? Number((values.filter((value) => value >= 70).length / values.length * 100).toFixed(1)) : 0,
    pct_ge_80: values.length ? Number((values.filter((value) => value >= 80).length / values.length * 100).toFixed(1)) : 0,
    pct_ge_90: values.length ? Number((values.filter((value) => value >= 90).length / values.length * 100).toFixed(1)) : 0,
    nonzero_bins: Object.values(hist).filter(Boolean).length,
    max_bin_share: values.length ? Number((Math.max(...Object.values(hist)) / values.length * 100).toFixed(1)) : 0,
    mean_panel_range: panels.length ? Number((panels.reduce((sum, panel) => sum + panel.range, 0) / panels.length).toFixed(1)) : 0,
    differentiated_panel_pct: panels.length ? Number((panels.filter((panel) => panel.unique_rounded_scores >= 3).length / panels.length * 100).toFixed(1)) : 0,
    histogram: hist,
  }
}

function summarizeBy(rows: GeminiDirectReviewRow[], field: 'rubric_name' | 'judge_name') {
  const groups = new Map<string, GeminiDirectReviewRow[]>()
  for (const row of rows) {
    const key = row[field] || 'Unknown'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)?.push(row)
  }
  return [...groups.entries()]
    .map(([name, groupRows]) => ({ name, ...summarizeGeminiDirectRows(groupRows) }))
    .sort((left, right) => right.mean - left.mean)
}

export async function runGeminiDirectPdfLab(input: {
  fileBytes: Uint8Array
  fileName: string
  mimeType?: string
  model?: string
  runMode?: GeminiDirectRunMode
  promptVariant?: GeminiDirectPromptVariant
  rubricIds?: string[]
  judgeIds?: string[]
  rubrics?: GeminiDirectRubric[]
  judges?: GeminiDirectJudge[]
  concurrency?: number
}): Promise<GeminiDirectLabResult> {
  const startedAt = performance.now()
  const model = normalizeGeminiModel(input.model || resolveGeminiDirectModel())
  const runMode = normalizeRunMode(input.runMode)
  const promptVariant = normalizePromptVariant(input.promptVariant)
  const mimeType = input.mimeType || 'application/pdf'
  const sourceRubrics = input.rubrics?.length ? input.rubrics : GEMINI_DIRECT_RUBRICS
  const sourceJudges = input.judges?.length ? input.judges : GEMINI_DIRECT_JUDGES
  const selectedRubricIds = new Set(input.rubricIds?.length ? input.rubricIds : sourceRubrics.map((rubric) => rubric.id))
  const selectedJudgeIds = new Set(input.judgeIds?.length ? input.judgeIds : sourceJudges.map((judge) => judge.id))
  const rubrics = sourceRubrics.filter((rubric) => selectedRubricIds.has(rubric.id))
  const judges = sourceJudges.filter((judge) => selectedJudgeIds.has(judge.id))

  if (!rubrics.length) throw new Error('Select at least one rubric')
  if (!judges.length) throw new Error('Select at least one judge')

  const uploaded = await withRetries('upload PDF to Gemini', () => uploadGeminiFile(input.fileBytes, input.fileName, mimeType))

  const rows: GeminiDirectReviewRow[] = []
  try {
    if (uploaded.state !== 'ACTIVE') await waitForGeminiFile(uploaded.name)

    if (runMode === 'fast') {
      const concurrency = input.concurrency
        ? Math.min(judges.length, Math.max(1, Math.round(input.concurrency)))
        : directLabConcurrency(judges.length)
      console.info(`[gemini-direct-pdf-lab] starting ${judges.length} fast judge batches with concurrency ${concurrency}`)
      const judgeRowGroups = await mapWithConcurrency(judges, concurrency, async (judge) => {
        try {
          const parsed = await callGeminiFastJudgeBatchWithFile({
            model,
            fileUri: uploaded.uri,
            mimeType,
            fileName: input.fileName,
            judge,
            rubrics,
            promptVariant,
          })
          const reviewsByRubric = extractRubricReviewMap(parsed.parsed, rubrics)
          return rubrics.map((rubric) => {
            const raw = reviewsByRubric.get(rubric.id)
            if (!raw) {
              return buildRow({
                fileName: input.fileName,
                rubric,
                judge,
                runMode,
                error: new Error(`Gemini omitted ${rubric.name} from the batched judge review`),
              })
            }
            return buildRow({
              fileName: input.fileName,
              rubric,
              judge,
              runMode,
              raw,
              repaired: parsed.repaired,
            })
          })
        } catch (error) {
          return rubrics.map((rubric) => buildRow({ fileName: input.fileName, rubric, judge, runMode, error }))
        }
      })

      rows.push(...judgeRowGroups.flat())
    } else {
      const cells = judges.flatMap((judge) => rubrics.map((rubric) => ({ judge, rubric })))
      const concurrency = input.concurrency
        ? Math.min(cells.length, Math.max(1, Math.round(input.concurrency)))
        : directLabConcurrency(cells.length)
      console.info(`[gemini-direct-pdf-lab] starting ${cells.length} full judge/rubric cells with concurrency ${concurrency}`)
      const fullRows = await mapWithConcurrency(cells, concurrency, async ({ judge, rubric }) => {
        try {
          const parsed = await callGeminiRubricCellWithFile({
            model,
            fileUri: uploaded.uri,
            mimeType,
            fileName: input.fileName,
          judge,
          rubric,
          promptVariant,
          labelSuffix: 'full cell',
          })
          return buildRow({
            fileName: input.fileName,
            rubric,
            judge,
            runMode,
            raw: unwrapSingleRubricReview(parsed.parsed, rubric),
            repaired: parsed.repaired,
          })
        } catch (error) {
          return buildRow({ fileName: input.fileName, rubric, judge, runMode, error })
        }
      })

      rows.push(...fullRows)
    }

    const incompleteRows = rows.filter((row) => {
      const rubric = rubrics.find((candidate) => candidate.id === row.rubric_id)
      return rubric ? rowCompletenessIssues(row, rubric).length > 0 : true
    })

    if (incompleteRows.length) {
      const fallbackConcurrency = input.concurrency
        ? Math.min(incompleteRows.length, Math.max(1, Math.round(input.concurrency)))
        : directLabFallbackConcurrency(incompleteRows.length)
      console.warn(`[gemini-direct-pdf-lab] retrying ${incompleteRows.length} incomplete judge cells individually with concurrency ${fallbackConcurrency}`)
      await mapWithConcurrency(incompleteRows, fallbackConcurrency, async (incompleteRow) => {
        const rubric = rubrics.find((candidate) => candidate.id === incompleteRow.rubric_id)
        const judge = judges.find((candidate) => candidate.id === incompleteRow.judge_id)
        if (!rubric || !judge) return
        try {
          const parsed = runMode === 'fast'
            ? await callGeminiFastJudgeBatchWithFile({
              model,
              fileUri: uploaded.uri,
              mimeType,
              fileName: input.fileName,
              judge,
              rubrics: [rubric],
              promptVariant,
            })
            : await callGeminiRubricCellWithFile({
              model,
              fileUri: uploaded.uri,
              mimeType,
              fileName: input.fileName,
              rubric,
              judge,
              promptVariant,
              labelSuffix: 'cell retry',
            })
          const replacement = buildRow({
            fileName: input.fileName,
            rubric,
            judge,
            runMode,
            raw: unwrapSingleRubricReview(parsed.parsed, rubric),
            repaired: parsed.repaired,
          })
          const replacementIssues = rowCompletenessIssues(replacement, rubric)
          const index = rows.indexOf(incompleteRow)
          if (index >= 0) rows[index] = replacement
          if (replacementIssues.length) {
            console.warn(`[gemini-direct-pdf-lab] ${rubric.id} ${judge.id}: fallback returned incomplete result (${replacementIssues.join('; ')})`)
          }
        } catch (error) {
          const index = rows.indexOf(incompleteRow)
          if (index >= 0) rows[index] = buildRow({ fileName: input.fileName, rubric, judge, runMode, error })
        }
      })
    }
  } finally {
    void deleteGeminiFile(uploaded.name)
  }

  return {
    ok: true,
    file_name: input.fileName,
    model,
    run_mode: runMode,
    prompt_variant: promptVariant,
    duration_ms: Math.round(performance.now() - startedAt),
    rows,
    summary: summarizeGeminiDirectRows(rows),
    by_rubric: summarizeBy(rows, 'rubric_name'),
    by_judge: summarizeBy(rows, 'judge_name'),
  }
}
