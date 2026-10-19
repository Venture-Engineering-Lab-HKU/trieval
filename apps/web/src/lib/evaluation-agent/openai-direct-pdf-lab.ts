import type OpenAI from 'openai'
import { withOpikSpan } from '@/lib/observability/opik'
import { UNTRUSTED_CONTENT_WARNING } from './constants'
import {
  GEMINI_DIRECT_JUDGES,
  GEMINI_DIRECT_PROMPT_VARIANTS,
  GEMINI_DIRECT_RUBRICS,
  buildRow,
  directGeminiFastJudgeBatchPrompt,
  directGeminiReviewPrompt,
  extractRubricReviewMap,
  rowCompletenessIssues,
  summarizeGeminiDirectRows,
  unwrapSingleRubricReview,
  type GeminiDirectJudge,
  type GeminiDirectLabResult,
  type GeminiDirectPromptVariant,
  type GeminiDirectReviewRow,
  type GeminiDirectRubric,
  type GeminiDirectRunMode,
} from './gemini-direct-pdf-lab'

// Product invariant: production PDF evaluations always use this exact model
// and reasoning effort. Keep this independent of profile and environment
// overrides so every PDF evaluation is reproducible against the same default.
export const OPENAI_DIRECT_PDF_MODEL = 'gpt-6-luna'
export const OPENAI_DIRECT_PDF_REASONING_EFFORT = 'medium' as const

let openAIClientPromise: Promise<OpenAI> | null = null

async function getOpenAIClient() {
  if (!openAIClientPromise) {
    openAIClientPromise = import('openai').then(({ default: OpenAI }) =>
      new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
        // The application owns its retry budget so SDK retries cannot multiply
        // three logical attempts into nine opaque HTTP attempts per reading.
        maxRetries: 0,
      })
    )
  }

  return openAIClientPromise
}

function getOpenAIApiKey() {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured')
  return apiKey
}

function normalizeRunMode(value: unknown): GeminiDirectRunMode {
  return value === 'full' ? 'full' : 'fast'
}

function normalizePromptVariant(value: unknown): GeminiDirectPromptVariant {
  return GEMINI_DIRECT_PROMPT_VARIANTS.some((variant) => variant.id === value)
    ? value as GeminiDirectPromptVariant
    : 'p3_structured'
}

function requestedConcurrency(totalItems: number) {
  if (totalItems <= 0) return 1
  const value = process.env.OPENAI_DIRECT_PDF_CONCURRENCY?.trim()
  if (!value) return Math.min(3, totalItems)
  if (['all', 'full', 'unlimited'].includes(value.toLowerCase())) return totalItems
  const configured = Number(value)
  if (!Number.isFinite(configured)) return Math.min(3, totalItems)
  return Math.max(1, Math.min(totalItems, Math.floor(configured)))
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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryDelay(error: unknown, attempt: number): number | null {
  const status = Number((error as { status?: number } | null)?.status || 0)
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()
  if (status === 429 || message.includes('rate limit') || message.includes('too many requests')) {
    return attempt * 5000
  }
  if ([408, 409, 500, 502, 503, 504].includes(status) || message.includes('timeout') || message.includes('temporarily')) {
    return attempt * 2500
  }
  if (
    message.includes('incomplete: max_output_tokens') ||
    message.includes('empty response') ||
    message.includes('invalid json')
  ) {
    return attempt * 250
  }
  return null
}

async function withRetries<T>(label: string, operation: (attempt: number) => Promise<T>): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await operation(attempt)
    } catch (error) {
      lastError = error
      const waitMs = retryDelay(error, attempt)
      if (attempt >= 3 || waitMs === null) throw error
      console.warn(`[openai-direct-pdf-lab] ${label}: retrying attempt ${attempt + 1}/3 in ${waitMs}ms`)
      await sleep(waitMs)
    }
  }
  throw lastError
}

function shortTextArraySchema() {
  return {
    type: 'array',
    items: { type: 'string' },
  }
}

function fastJudgeBatchResponseSchema(rubrics: GeminiDirectRubric[]) {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      rubric_reviews: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            rubric_id: { type: 'string', enum: rubrics.map((rubric) => rubric.id) },
            overall_score_0_100: { type: 'number', minimum: 0, maximum: 100 },
            recommendation: { type: 'string', enum: ['yes', 'borderline', 'no'] },
            strengths: shortTextArraySchema(),
            concerns: shortTextArraySchema(),
            recommendations: shortTextArraySchema(),
            judge_specific_take: { type: 'string' },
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
    type: 'object',
    additionalProperties: false,
    properties: {
      scores: {
        type: 'object',
        additionalProperties: false,
        properties: Object.fromEntries(criterionIds.map((criterionId) => [
          criterionId,
          { type: 'number', minimum: 1, maximum: 10 },
        ])),
        required: criterionIds,
      },
      overall_visual_grounding: { type: 'string' },
      criterion_reasoning: {
        type: 'object',
        additionalProperties: false,
        properties: Object.fromEntries(criterionIds.map((criterionId) => [
          criterionId,
          { type: 'string' },
        ])),
        required: criterionIds,
      },
      slide_references: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            slide_number: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['slide_number', 'reason'],
        },
      },
      judge_specific_take: { type: 'string' },
      recommendation: { type: 'string', enum: ['yes', 'borderline', 'no'] },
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

function parseResponseJson(response: {
  output_text?: string
  status?: string | null
  incomplete_details?: { reason?: string | null } | null
}) {
  if (response.status === 'incomplete') {
    throw new Error(`OpenAI response was incomplete: ${response.incomplete_details?.reason || 'unknown reason'}`)
  }
  const text = response.output_text?.trim()
  if (!text) throw new Error('OpenAI returned an empty response')
  try {
    return JSON.parse(text) as unknown
  } catch (error) {
    throw new Error(`OpenAI returned invalid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
}

async function callOpenAIWithPdf(input: {
  fileDataUrl: string
  fileName: string
  prompt: string
  label: string
  schema: Record<string, unknown>
  maxOutputTokens: number
  expandOutputOnRetry?: boolean
}) {
  getOpenAIApiKey()
  const client = await getOpenAIClient()

  return withOpikSpan({
    name: 'evaluation.llm.openai_direct_pdf',
    type: 'llm',
    provider: 'openai',
    model: OPENAI_DIRECT_PDF_MODEL,
    input: {
      label: input.label,
      file_name: input.fileName,
      reasoning_effort: OPENAI_DIRECT_PDF_REASONING_EFFORT,
      pdf_detail: 'high',
      max_output_tokens: input.maxOutputTokens,
    },
    metadata: {
      label: input.label,
      file_name: input.fileName,
      reasoning_effort: OPENAI_DIRECT_PDF_REASONING_EFFORT,
      pdf_detail: 'high',
    },
    output: (parsed) => ({
      label: input.label,
      parsed,
    }),
  }, () => withRetries(input.label, async (attempt) => {
    const maxOutputTokens = input.expandOutputOnRetry
      ? Math.min(128000, input.maxOutputTokens * (2 ** (attempt - 1)))
      : input.maxOutputTokens
    const response = await client.responses.create({
      model: OPENAI_DIRECT_PDF_MODEL,
      instructions: UNTRUSTED_CONTENT_WARNING,
      input: [
        {
          role: 'user',
          content: [
            {
              type: 'input_file',
              filename: input.fileName,
              file_data: input.fileDataUrl,
              detail: 'high',
            },
            {
              type: 'input_text',
              text: input.prompt,
            },
          ],
        },
      ],
      reasoning: {
        effort: OPENAI_DIRECT_PDF_REASONING_EFFORT,
      },
      max_output_tokens: maxOutputTokens,
      store: false,
      text: {
        verbosity: 'low',
        format: {
          type: 'json_schema',
          name: 'trieval_pdf_review',
          strict: true,
          schema: input.schema,
        },
      },
    })

    return parseResponseJson(response)
  }))
}

/**
 * Run a schema-constrained, score-free reading against the original PDF.
 *
 * The judge-owned production pipeline uses this entry point for its shared
 * evidence passes. Keeping it beside the established direct-PDF client means
 * model identity, retry behaviour, tracing, size limits, and credential
 * handling stay identical to the existing production path.
 */
export async function runOpenAIDirectPdfJson(input: {
  fileBytes: Uint8Array
  fileName: string
  prompt: string
  label: string
  schema: Record<string, unknown>
  maxOutputTokens?: number
}): Promise<unknown> {
  if (input.fileBytes.byteLength === 0) {
    throw new Error('OpenAI direct PDF reading received an empty file')
  }
  if (input.fileBytes.byteLength >= 50 * 1024 * 1024) {
    throw new Error('OpenAI direct PDF reading requires PDFs smaller than 50 MB')
  }

  const fileDataUrl = `data:application/pdf;base64,${Buffer.from(input.fileBytes).toString('base64')}`
  return callOpenAIWithPdf({
    fileDataUrl,
    fileName: input.fileName,
    prompt: input.prompt,
    label: input.label,
    schema: input.schema,
    maxOutputTokens: input.maxOutputTokens || 5000,
    expandOutputOnRetry: true,
  })
}

async function callFastJudgeBatch(input: {
  fileDataUrl: string
  fileName: string
  judge: GeminiDirectJudge
  rubrics: GeminiDirectRubric[]
  promptVariant: GeminiDirectPromptVariant
  guidancePrompt?: string
}) {
  return callOpenAIWithPdf({
    fileDataUrl: input.fileDataUrl,
    fileName: input.fileName,
    prompt: directGeminiFastJudgeBatchPrompt({
      fileName: input.fileName,
      judge: input.judge,
      rubrics: input.rubrics,
      promptVariant: input.promptVariant,
      guidancePrompt: input.guidancePrompt,
    }),
    label: `fast judge batch ${input.judge.id}`,
    schema: fastJudgeBatchResponseSchema(input.rubrics),
    maxOutputTokens: Math.max(6000, input.rubrics.length * 900),
  })
}

async function callFullRubricCell(input: {
  fileDataUrl: string
  fileName: string
  judge: GeminiDirectJudge
  rubric: GeminiDirectRubric
  promptVariant: GeminiDirectPromptVariant
  guidancePrompt?: string
  labelSuffix?: string
}) {
  return callOpenAIWithPdf({
    fileDataUrl: input.fileDataUrl,
    fileName: input.fileName,
    prompt: directGeminiReviewPrompt({
      fileName: input.fileName,
      judge: input.judge,
      rubric: input.rubric,
      promptVariant: input.promptVariant,
      guidancePrompt: input.guidancePrompt,
    }),
    label: `${input.rubric.id} ${input.judge.id} ${input.labelSuffix || 'full cell'}`,
    schema: singleRubricResponseSchema(input.rubric),
    maxOutputTokens: 6000,
  })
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

export async function runOpenAIDirectPdfLab(input: {
  fileBytes: Uint8Array
  fileName: string
  mimeType?: string
  runMode?: GeminiDirectRunMode
  promptVariant?: GeminiDirectPromptVariant
  rubricIds?: string[]
  judgeIds?: string[]
  rubrics?: GeminiDirectRubric[]
  judges?: GeminiDirectJudge[]
  guidancePrompt?: string
}): Promise<GeminiDirectLabResult> {
  const startedAt = performance.now()
  const mimeType = input.mimeType || 'application/pdf'
  if (mimeType !== 'application/pdf') {
    throw new Error(`OpenAI direct PDF review only accepts application/pdf, received ${mimeType}`)
  }
  if (input.fileBytes.byteLength === 0) {
    throw new Error('OpenAI direct PDF review received an empty file')
  }
  if (input.fileBytes.byteLength >= 50 * 1024 * 1024) {
    throw new Error('OpenAI direct PDF review requires PDFs smaller than 50 MB')
  }

  const runMode = normalizeRunMode(input.runMode)
  const promptVariant = normalizePromptVariant(input.promptVariant)
  const sourceRubrics = input.rubrics?.length ? input.rubrics : GEMINI_DIRECT_RUBRICS
  const sourceJudges = input.judges?.length ? input.judges : GEMINI_DIRECT_JUDGES
  const selectedRubricIds = new Set(input.rubricIds?.length ? input.rubricIds : sourceRubrics.map((rubric) => rubric.id))
  const selectedJudgeIds = new Set(input.judgeIds?.length ? input.judgeIds : sourceJudges.map((judge) => judge.id))
  const rubrics = sourceRubrics.filter((rubric) => selectedRubricIds.has(rubric.id))
  const judges = sourceJudges.filter((judge) => selectedJudgeIds.has(judge.id))

  if (!rubrics.length) throw new Error('Select at least one rubric')
  if (!judges.length) throw new Error('Select at least one judge')

  const fileDataUrl = `data:application/pdf;base64,${Buffer.from(input.fileBytes).toString('base64')}`
  const rows: GeminiDirectReviewRow[] = []

  if (runMode === 'fast') {
    const concurrency = requestedConcurrency(judges.length)
    console.info(`[openai-direct-pdf-lab] starting ${judges.length} fast judge batches with concurrency ${concurrency}`)
    const judgeRowGroups = await mapWithConcurrency(judges, concurrency, async (judge) => {
      try {
        const parsed = await callFastJudgeBatch({
          fileDataUrl,
          fileName: input.fileName,
          judge,
          rubrics,
          promptVariant,
          guidancePrompt: input.guidancePrompt,
        })
        const reviewsByRubric = extractRubricReviewMap(parsed, rubrics)
        return rubrics.map((rubric) => {
          const raw = reviewsByRubric.get(rubric.id)
          return buildRow({
            fileName: input.fileName,
            rubric,
            judge,
            runMode,
            raw,
            error: raw ? undefined : new Error(`OpenAI omitted ${rubric.name} from the batched judge review`),
          })
        })
      } catch (error) {
        return rubrics.map((rubric) => buildRow({ fileName: input.fileName, rubric, judge, runMode, error }))
      }
    })
    rows.push(...judgeRowGroups.flat())
  } else {
    const cells = judges.flatMap((judge) => rubrics.map((rubric) => ({ judge, rubric })))
    const concurrency = requestedConcurrency(cells.length)
    console.info(`[openai-direct-pdf-lab] starting ${cells.length} full judge/rubric cells with concurrency ${concurrency}`)
    const fullRows = await mapWithConcurrency(cells, concurrency, async ({ judge, rubric }) => {
      try {
        const parsed = await callFullRubricCell({
          fileDataUrl,
          fileName: input.fileName,
          judge,
          rubric,
          promptVariant,
          guidancePrompt: input.guidancePrompt,
        })
        return buildRow({
          fileName: input.fileName,
          rubric,
          judge,
          runMode,
          raw: unwrapSingleRubricReview(parsed, rubric),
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
    const concurrency = requestedConcurrency(incompleteRows.length)
    console.warn(`[openai-direct-pdf-lab] retrying ${incompleteRows.length} incomplete cells with concurrency ${concurrency}`)
    await mapWithConcurrency(incompleteRows, concurrency, async (incompleteRow) => {
      const rubric = rubrics.find((candidate) => candidate.id === incompleteRow.rubric_id)
      const judge = judges.find((candidate) => candidate.id === incompleteRow.judge_id)
      if (!rubric || !judge) return
      try {
        const parsed = runMode === 'fast'
          ? await callFastJudgeBatch({
            fileDataUrl,
            fileName: input.fileName,
            judge,
            rubrics: [rubric],
            promptVariant,
            guidancePrompt: input.guidancePrompt,
          })
          : await callFullRubricCell({
            fileDataUrl,
            fileName: input.fileName,
            judge,
            rubric,
            promptVariant,
            guidancePrompt: input.guidancePrompt,
            labelSuffix: 'cell retry',
          })
        const raw = runMode === 'fast'
          ? extractRubricReviewMap(parsed, [rubric]).get(rubric.id)
          : unwrapSingleRubricReview(parsed, rubric)
        const replacement = buildRow({
          fileName: input.fileName,
          rubric,
          judge,
          runMode,
          raw,
          error: raw ? undefined : new Error(`OpenAI omitted ${rubric.name} from the retry`),
        })
        const index = rows.indexOf(incompleteRow)
        if (index >= 0) rows[index] = replacement
      } catch (error) {
        const index = rows.indexOf(incompleteRow)
        if (index >= 0) rows[index] = buildRow({ fileName: input.fileName, rubric, judge, runMode, error })
      }
    })
  }

  return {
    ok: true,
    file_name: input.fileName,
    model: OPENAI_DIRECT_PDF_MODEL,
    run_mode: runMode,
    prompt_variant: promptVariant,
    duration_ms: Math.round(performance.now() - startedAt),
    rows,
    summary: summarizeGeminiDirectRows(rows),
    by_rubric: summarizeBy(rows, 'rubric_name'),
    by_judge: summarizeBy(rows, 'judge_name'),
  }
}
