import { evaluateWithAnthropic } from '@/lib/llm/anthropic'
import { evaluateWithDeepSeek } from '@/lib/llm/deepseek'
import { evaluateWithGroq } from '@/lib/llm/groq'
import { evaluateWithOpenAI } from '@/lib/llm/openai'
import type { EffectiveEvaluationSettings } from '@/lib/profiles/settings-manager'
import type { Judge } from '@/lib/types'
import { withOpikSpan } from '@/lib/observability/opik'
import { buildCodexOutputSchema } from './codex-reviewer'
import {
  buildCodexReviewerPrompt,
  buildCodexReviewerResult,
  parseProductionReviewerJson,
} from './gemini-production-reviewer'
import { isExecutionEngineConfigured, resolveExecutionEngineModel, type SupportedDirectExecutionEngine } from './execution-provider'
import type { EvaluationDepth, ReviewerEvaluationResult, SanitizedEvidencePackage } from './types'

function parseResponse(value: unknown): unknown {
  if (typeof value !== 'string') return value
  return parseProductionReviewerJson(value)
}

async function evaluateDirectPrompt(input: {
  engine: SupportedDirectExecutionEngine
  model: string
  prompt: string
  schema: unknown
  reasoningEffort: 'low' | 'medium' | 'high'
}) {
  switch (input.engine) {
    case 'Claude':
      return evaluateWithAnthropic(input.prompt, input.model, input.schema)
    case 'OpenAI':
      return evaluateWithOpenAI(input.prompt, input.model, input.schema, { reasoningEffort: input.reasoningEffort })
    case 'DeepSeek':
      return evaluateWithDeepSeek(input.prompt, input.schema, input.model)
    case 'Groq':
      return evaluateWithGroq(input.prompt, input.model, input.schema)
    default:
      throw new Error(`The ${input.engine} direct reviewer is not implemented.`)
  }
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await mapper(items[index])
    }
  })
  await Promise.all(workers)
  return results
}

export async function runDirectExecutionReviewerPanel(input: {
  engine: SupportedDirectExecutionEngine
  judges: Judge[]
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
  evaluationDepth: EvaluationDepth
  representationId: string
  concurrency?: number
  requestedOutputFields?: string[]
  customOutputInstruction?: string | null
}): Promise<ReviewerEvaluationResult[]> {
  if (input.judges.length === 0) return []
  const model = resolveExecutionEngineModel(input.engine)
  if (!model) throw new Error(`No default model is configured for ${input.engine}.`)
  if (!isExecutionEngineConfigured(input.engine)) {
    throw new Error(`${input.engine} is not configured on the evaluation server.`)
  }
  const schema = buildCodexOutputSchema(input.settings, input.requestedOutputFields)
  const concurrency = Math.min(input.judges.length, Math.max(1, input.concurrency || input.judges.length))

  return mapWithConcurrency(input.judges, concurrency, async (judge) => {
    const prompt = buildCodexReviewerPrompt({
      judge,
      evidence: input.evidence,
      settings: input.settings,
      evaluationDepth: input.evaluationDepth,
      representationId: input.representationId,
      requestedOutputFields: input.requestedOutputFields,
      customOutputInstruction: input.customOutputInstruction,
    })
    const raw = await withOpikSpan({
      name: 'evaluation.llm.direct_execution',
      type: 'llm',
      provider: input.engine.toLowerCase(),
      model,
      input: {
        judge_id: judge.judge_id,
        prompt,
        response_schema: 'provided',
      },
      output: (result) => ({ result }),
    }, () => evaluateDirectPrompt({
      engine: input.engine,
      model,
      prompt,
      schema,
      reasoningEffort: input.evaluationDepth === 'detailed' ? 'medium' : 'low',
    }))

    return buildCodexReviewerResult({
      judge,
      settings: input.settings,
      prompt,
      raw: parseResponse(raw),
      model,
      evaluationDepth: input.evaluationDepth,
      requestedOutputFields: input.requestedOutputFields,
      provider: input.engine.toLowerCase(),
      pipeline: `production_${input.engine.toLowerCase()}_reviewer`,
    })
  })
}
