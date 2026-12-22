import { z, type ZodType } from 'zod'
import { executeApprovedTool, executeTool } from '@/lib/assistant/tools/executor'
import { registryForSurface } from '@/lib/assistant/tools/registry'
import {
  now,
  uid,
  type ApprovalDecision,
  type ApprovalRequest,
  type Message,
  type MessageTag,
  type ProfileJudge,
  type RunInput,
  type RunResponse,
  type ToolCall,
  type ToolEvent,
  type ToolName,
} from '@/lib/assistant/runtime/state'
import { profileFromSurface, templateDigest } from '@/lib/assistant/surfaces/profile-editor/adapter'
import {
  buildSourceContext,
  enforceSourceReviewReadOnly,
  isSourceReviewRequest,
  isUnsafeSourceReviewAnswer,
  safeSourceReviewFallback,
} from '@/lib/assistant/surfaces/profile-editor/guardrails'
import { styleJudge } from '@/lib/assistant/surfaces/profile-editor/judge-style'
import {
  profileEditorComposerInstructions,
  profileEditorPlannerInstructions,
  type PromptSpec,
} from '@/lib/assistant/surfaces/profile-editor/instructions'
import { DEEPSEEK_CONFIG, deepSeekChat, deepSeekConfigured } from '@/lib/llm/deepseek'
import { withOpikSpan } from '@/lib/observability/opik'
import { traceTextSummary } from '@/lib/observability/redaction'
import type { EvaluationMetric, EvaluationSubcriterion } from '@/lib/types'

const subcriterionSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string().default(''),
  weight: z.number().optional(),
})

const metricSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string(),
  weight: z.number(),
  order: z.number().optional(),
  min_score: z.number().optional(),
  max_score: z.number().optional(),
  score_step: z.number().optional(),
  subcriteria: z.array(subcriterionSchema).default([]),
  evidence_requirements: z.array(z.string()).default([]),
})

const optionalJudgeText = z.string().nullish().transform(value => value ?? '')
const judgeNumberText = (fallback = '') => z.union([z.string(), z.number()]).nullish()
  .transform(value => value == null ? fallback : String(value))

const judgeSchema = z.object({
  custom_judge_id: z.string().nullable().optional(),
  source_judge_id: z.string().nullable().optional(),
  name: z.string(),
  role_label: optionalJudgeText,
  title: optionalJudgeText,
  firm: optionalJudgeText,
  expertise: optionalJudgeText,
  years_in_vc: judgeNumberText(),
  investment_strategy: optionalJudgeText,
  personality: optionalJudgeText,
  strictness: judgeNumberText('3'),
  risk_tolerance: judgeNumberText('3'),
  experience_level: judgeNumberText('3'),
  industry_focus: z.union([z.string(), z.array(z.string())]).nullish()
    .transform(value => Array.isArray(value) ? value.join(', ') : value ?? ''),
  authoring_mode: z.enum(['form', 'prompt']).nullish().transform(value => value ?? 'form'),
  prompt_override: optionalJudgeText,
})

const toolCallSchema = z.object({
  name: z.enum([
    'read_profile',
    'update_profile_details',
    'add_rubric_metric',
    'update_rubric',
    'update_evaluator_prompt',
    'add_judge',
    'update_judges',
    'validate_profile',
  ]),
  arguments: z.record(z.string(), z.unknown()).default({}),
})

const planSchema = z.object({
  mode: z.enum(['answer', 'tool_call']),
  answer: z.string().default(''),
  tool_call: toolCallSchema.nullable().default(null),
})

const composeSchema = z.object({
  answer: z.string(),
  tags: z.array(z.enum(['Discussing', 'Needs approval', 'Applied', 'Blocked', 'Review required'])).default(['Discussing']),
})

type Plan = z.infer<typeof planSchema>
type ComposeResult = z.infer<typeof composeSchema>

type CompleteJsonInput<T> = {
  prompt: PromptSpec
  context: Record<string, unknown>
  schema: ZodType<T>
  schemaName: string
  fallback: T
  temperature?: number
  semanticValidator?: (value: T) => boolean
}

// The first complete JSON object in a reply. The model sometimes adds one
// closing brace too many after a long judge, or a sentence after the object.
function firstJsonObject(content: string): string | null {
  const start = content.indexOf('{')
  if (start < 0) return null
  let depth = 0, inString = false, escaped = false
  for (let index = start; index < content.length; index += 1) {
    const character = content[index]
    if (inString) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') inString = false
      continue
    }
    if (character === '"') inString = true
    else if (character === '{') depth += 1
    else if (character === '}') {
      depth -= 1
      if (depth === 0) return content.slice(start, index + 1)
    }
  }
  return null
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch {
    const fenced = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
    const candidate = firstJsonObject(fenced?.[1] || content)
    if (candidate) return JSON.parse(candidate)
    throw new Error('Model did not return valid JSON')
  }
}

function renderContext(context: Record<string, unknown>) {
  return Object.entries(context)
    .map(([key, value]) => `${key}:\n${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}`)
    .join('\n\n')
}

function summarize(value: unknown): unknown {
  if (typeof value === 'string') return { preview: traceTextSummary(value, 300), length: value.length }
  if (Array.isArray(value)) return { type: 'array', count: value.length }
  if (value && typeof value === 'object') return { type: 'object', keys: Object.keys(value).slice(0, 20) }
  return value
}

function summarizeContext(context: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(context).map(([key, value]) => [key, summarize(value)]))
}

function jsonInstruction(schemaName: string) {
  const common = [
    `Return exactly one valid JSON object for ${schemaName}.`,
    'Do not include markdown fences or prose outside JSON.',
    'Use empty arrays instead of null for list fields.',
  ]

  if (schemaName === 'profile_editor_plan') {
    return [
      ...common,
      'Required shape:',
      '{"mode":"answer","answer":"plain user-facing answer","tool_call":null}',
      'or',
      '{"mode":"tool_call","answer":"","tool_call":{"name":"tool_name","arguments":{}}}',
      'Allowed tool_call.name values: read_profile, update_profile_details, add_rubric_metric, update_rubric, update_evaluator_prompt, add_judge, update_judges, validate_profile.',
      'Never return tool_calls, function_call, actions, commentary, or nested arrays of tool calls.',
      'When the user requests a change, mode must be tool_call. Do not return an answer that merely promises, previews, or describes a later tool call.',
      'When the user confirms a previously discussed change, rebuild the complete tool arguments from history, source_documents, and visible_template. Never return empty content because the prior proposal was written in prose.',
      'To add one scoring part use add_rubric_metric with arguments.metric. To add one judge use add_judge with arguments.judge.',
      'To write or replace all scoring parts use update_rubric with the complete metrics array. To create or replace the judges use update_judges with the complete judges array.',
      'update_rubric arguments shape:',
      '{"rubricName":"short name","rubricDescription":"one sentence","metrics":[{"id":"stable_snake_case_id","name":"1 to 4 words","description":"one or two plain sentences about the deck, starting with Whether or How","weight":25,"subcriteria":[{"name":"short observable signal"},{"name":"short observable signal"}],"evidence_requirements":[]}]}',
      'For update_rubric, metrics must contain every scoring part (3 to 6 unless the user gave a number), weights must be whole JSON numbers totaling 100, and the array must never be empty.',
      'add_rubric_metric arguments shape: {"metric":{"id":"stable_snake_case_id","name":"1 to 4 words","description":"one or two plain sentences about the deck, starting with Whether or How","weight":20,"subcriteria":[{"name":"short observable signal"}],"evidence_requirements":[]}}.',
      'Judge object shape (house style, every value short):',
      '{"name":"one first name","role_label":"the lens: a role of 2 to 4 words","title":"job title of 2 to 3 words","firm":"","expertise":"one line listing 3 to 5 areas","investment_strategy":"one or two sentences: what this judge rewards and what costs points","personality":"one short line on how they behave","strictness":3,"risk_tolerance":3,"experience_level":4,"industry_focus":"2 or 3 areas","authoring_mode":"form","prompt_override":""}',
      'For update_judges, judges must contain every judge (3 unless the user gave a number), each a different lens, with varied strictness and risk_tolerance, and the array must never be empty. For add_judge, arguments.judge is the one new judge only.',
      'Never write a long prompt for a judge and never assign scoring parts to a judge. Do not use update_evaluator_prompt.',
    ].join('\n')
  }

  if (schemaName === 'profile_editor_response') {
    return [
      ...common,
      'Required shape:',
      '{"answer":"plain user-facing answer","tags":["Discussing"]}',
    ].join('\n')
  }

  return common.join('\n')
}

function coerceStructuredOutput(schemaName: string, candidate: unknown): unknown {
  if (schemaName !== 'profile_editor_plan' || !candidate || typeof candidate !== 'object') return candidate

  const value = candidate as Record<string, unknown>
  if (typeof value.mode === 'string') return value

  if (Array.isArray(value.tool_calls) && value.tool_calls[0] && typeof value.tool_calls[0] === 'object') {
    return {
      mode: 'tool_call',
      answer: '',
      tool_call: value.tool_calls[0],
    }
  }

  if (value.tool_call && typeof value.tool_call === 'object') {
    return {
      mode: 'tool_call',
      answer: '',
      tool_call: value.tool_call,
    }
  }

  const answer = typeof value.answer === 'string'
    ? value.answer
    : typeof value.response === 'string'
      ? value.response
      : typeof value.message === 'string'
        ? value.message
        : ''
  if (answer) {
    return {
      mode: 'answer',
      answer,
      tool_call: null,
    }
  }

  return candidate
}

// Scout answers with DeepSeek (lib/llm/deepseek.ts). A reply that does not
// parse or fails the schema is asked for once more before the fallback.
const SCOUT_ATTEMPTS = 2

async function callDeepSeek<T>(input: CompleteJsonInput<T>) {
  const reply = await deepSeekChat({
    messages: [
      { role: 'system', content: input.prompt.system },
      { role: 'user', content: `${renderContext(input.context)}\n\n${jsonInstruction(input.schemaName)}` },
    ],
    json: true,
    temperature: input.temperature ?? 0.2,
    maxTokens: 4500,
  })
  if (!reply.content) throw new Error('DeepSeek returned no content')
  return parseJson(reply.content)
}

async function completeJson<T>(input: CompleteJsonInput<T>): Promise<T> {
  if (!deepSeekConfigured()) return input.fallback

  for (let attempt = 1; attempt <= SCOUT_ATTEMPTS; attempt += 1) {
    try {
      const candidate = await withOpikSpan({
        name: 'assistant.llm.structured_output',
        type: 'llm',
        provider: 'deepseek',
        model: DEEPSEEK_CONFIG.model,
        input: {
          prompt: { name: input.prompt.name, version: input.prompt.version },
          schema_name: input.schemaName,
          runtime_context: summarizeContext(input.context),
        },
        metadata: {
          prompt_name: input.prompt.name,
          prompt_version: input.prompt.version,
          schema_name: input.schemaName,
          attempt_index: attempt,
        },
        output: (value) => ({ schema_name: input.schemaName, parsed: value }),
      }, () => callDeepSeek(input))
      const parsed = input.schema.safeParse(coerceStructuredOutput(input.schemaName, candidate))
      if (parsed.success) {
        if (!input.semanticValidator || input.semanticValidator(parsed.data)) return parsed.data
        console.warn('[assistant] semantic output guard rejected model response')
      } else {
        console.warn('[assistant] schema parse failed', parsed.error.flatten())
      }
    } catch (error) {
      console.warn('[assistant] model attempt failed', error)
    }
  }

  return input.fallback
}

function assistantMessage(content: string, tags: MessageTag[] = ['Discussing'], approvals: ApprovalRequest[] = []): Message {
  return {
    id: uid('msg'),
    role: 'assistant',
    content,
    parts: approvals.length
      ? [{ type: 'text', text: content }, ...approvals.map((request) => ({ type: 'approval' as const, request }))]
      : undefined,
    created_at: now(),
    tags,
  }
}

function normalizeText(value: string) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

function slug(value: string, fallback: string) {
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return /^[a-z]/.test(normalized) ? normalized : fallback
}

function normalizeMetric(metric: z.infer<typeof metricSchema>, index: number): EvaluationMetric {
  const id = metric.id || slug(metric.name, `metric_${index + 1}`)
  return {
    id,
    name: metric.name,
    description: metric.description,
    weight: metric.weight,
    order: metric.order || index + 1,
    min_score: metric.min_score || 1,
    max_score: metric.max_score || 10,
    score_step: metric.score_step || 0.1,
    subcriteria: metric.subcriteria.map((item, signalIndex): EvaluationSubcriterion => ({
      id: item.id || `${id}_signal_${signalIndex + 1}`,
      name: item.name,
      // A signal is one short line; a description that repeats it adds nothing.
      description: item.description && item.description.trim() !== item.name.trim() ? item.description : '',
      weight: item.weight || 0,
    })),
    evidence_requirements: metric.evidence_requirements,
    score_anchors: [
      { score: 3, label: 'Weak', description: 'Evidence is missing, vague, or not connected to this metric.' },
      { score: 7, label: 'Strong', description: 'Evidence is specific and mostly supports this metric.' },
      { score: 10, label: 'Excellent', description: 'Evidence is specific, convincing, and directly supports the evaluation decision.' },
    ],
    calibration_examples: [],
  }
}

function normalizeJudge(judge: z.infer<typeof judgeSchema>, index: number): ProfileJudge {
  return styleJudge(judge, index)
}

function normalizeToolCall(call: z.infer<typeof toolCallSchema>): ToolCall {
  let args = call.arguments || {}
  if (call.name === 'update_rubric') {
    const metrics = Array.isArray(args.metrics)
      ? z.array(metricSchema).safeParse(args.metrics)
      : null
    args = {
      ...args,
      metrics: metrics?.success ? metrics.data.map(normalizeMetric) : [],
    }
  }
  if (call.name === 'update_judges') {
    const judges = Array.isArray(args.judges)
      ? z.array(judgeSchema).safeParse(args.judges)
      : null
    args = {
      ...args,
      judges: judges?.success ? judges.data.map(normalizeJudge) : [],
    }
  }
  if (call.name === 'add_judge') {
    const judge = args.judge && typeof args.judge === 'object'
      ? judgeSchema.safeParse(args.judge)
      : judgeSchema.safeParse(args)
    args = {
      ...args,
      judge: judge.success ? normalizeJudge(judge.data, 0) : args.judge,
    }
  }
  return {
    id: uid('tool_call'),
    name: call.name as ToolName,
    arguments: args,
  }
}

const CHANGE_REQUEST = /\b(create|add|write|make|build|set up|setup|generate|draft|replace|rewrite|improve|change|update|edit|remove|delete|fix|rename|rebalance|tune|adjust|proceed|apply|implement|do it|yes)\b/

function deterministicPlan(input: RunInput): Plan | null {
  const text = normalizeText(input.message)
  if (/^(hi|hello|hey|yo)$/.test(text)) {
    return { mode: 'answer', answer: 'Hi. I can review this template, write its scoring parts, or create its judges.', tool_call: null }
  }
  if (/^(how are you|how are you doing|what's up|whats up)\??$/.test(text)) {
    return { mode: 'answer', answer: 'I am doing fine. What would you like to work on?', tool_call: null }
  }
  if (/\b(what can you do|give me your intro|introduce yourself|who are you)\b/.test(text)) {
    return { mode: 'answer', answer: 'I am Scout. I can review this template, write or improve its scoring parts, and create or adjust its judges. You see every change before it is applied.', tool_call: null }
  }
  if (isSourceReviewRequest(input)) return null
  // A request to change something is never answered with a read: "create judges
  // for the current template" is a change, even though it says "current".
  if (CHANGE_REQUEST.test(text)) return null
  if (/\b(think|opinion|review|assess|look at|current|what.*template|what.*profile|what.*scoring|what.*rubric|what.*rubrics|what.*criteria|what.*metric|what.*judges|read|show|summarize|summarise)\b/.test(text)) {
    return { mode: 'tool_call', answer: '', tool_call: { name: 'read_profile', arguments: {} } }
  }
  return null
}

function plannerUnavailablePlan(): Plan {
  return {
    mode: 'answer',
    answer: 'I could not prepare that change this time, so nothing was changed. Please send it again.',
    tool_call: null,
  }
}

function profileDigest(input: RunInput) {
  return templateDigest(profileFromSurface(input.surfaceContext))
}

function historyForModel(input: RunInput, sourceReview: boolean) {
  const history = input.history.slice(-8)
  if (!sourceReview) return history

  // Source-only turns do not need previous assistant output. Omitting it prevents
  // an earlier bad response or template disclosure from being repeated.
  return history
    .filter((item) => item.role === 'user')
    .map((item) => ({ ...item, content: item.content.slice(0, 2_000) }))
}

async function plan(input: RunInput): Promise<Plan> {
  const deterministic = deterministicPlan(input)
  if (deterministic) return deterministic
  const sourceReview = isSourceReviewRequest(input)

  return completeJson({
    prompt: profileEditorPlannerInstructions,
    context: {
      user_message: input.message,
      history: historyForModel(input, sourceReview),
      ...(sourceReview ? {} : { visible_template: profileDigest(input) }),
      allowed_tools: input.surfaceContext.allowedTools || [],
      pending_approvals: input.surfaceContext.pendingApprovals || [],
      source_documents: buildSourceContext(input.sources, input.currentSourceIds),
    },
    schema: planSchema,
    schemaName: 'profile_editor_plan',
    fallback: plannerUnavailablePlan(),
    temperature: 0.2,
  })
}

function observedPayload(input: {
  plan: Plan
  toolCall: ToolCall | null
  executionStatus: 'none' | 'executed' | 'interrupted' | 'failed'
  toolResult?: unknown
  approvalRequest?: ApprovalRequest
}) {
  return {
    plan: input.plan,
    tool_call: input.toolCall,
    execution_status: input.executionStatus,
    tool_result: input.toolResult,
    approval_request: input.approvalRequest,
  }
}

function fallbackCompose(input: RunInput, observation: ReturnType<typeof observedPayload>): ComposeResult {
  if (isSourceReviewRequest(input)) {
    if (observation.plan.mode === 'answer'
      && observation.plan.answer
      && !/could not prepare that change/i.test(observation.plan.answer)
      && !isUnsafeSourceReviewAnswer(observation.plan.answer)) {
      return { answer: observation.plan.answer, tags: ['Discussing'] }
    }
    return { answer: safeSourceReviewFallback(input.sources), tags: ['Review required'] }
  }
  if (observation.execution_status === 'interrupted') {
    return {
      answer: 'I prepared the change. Review it below, then accept it to put it in the template.',
      tags: ['Needs approval'],
    }
  }
  if (observation.execution_status === 'failed') {
    const result = observation.tool_result && typeof observation.tool_result === 'object'
      ? observation.tool_result as { error?: unknown }
      : null
    const detail = typeof result?.error === 'string' ? ` ${result.error}` : ''
    return {
      answer: `I could not apply that change.${detail}`,
      tags: ['Blocked'],
    }
  }
  if (observation.tool_call?.name === 'read_profile') {
    const profile = profileFromSurface(input.surfaceContext)
    if (!profile) return { answer: 'I cannot see a template to review.', tags: ['Blocked'] }
    const parts = `${profile.metrics.length} scoring part${profile.metrics.length === 1 ? '' : 's'}`
    const judges = `${profile.judges.length} judge${profile.judges.length === 1 ? '' : 's'}`
    return {
      answer: `This template has ${parts} and ${judges}.${profile.metrics.length < 3 ? ' Ask me to write the scoring parts.' : ''}${profile.judges.length < 3 ? ' It needs at least 3 judges before it can be saved; ask me to create them.' : ''}`,
      tags: ['Discussing'],
    }
  }
  if (observation.execution_status === 'executed') {
    if (observation.tool_call?.name === 'validate_profile') {
      const result = observation.tool_result && typeof observation.tool_result === 'object'
        ? observation.tool_result as { data?: { valid?: boolean; errors?: string[]; warnings?: string[] } }
        : null
      const validation = result?.data
      if (!validation) return { answer: 'I checked the template, but could not read the result.', tags: ['Review required'] }
      if (validation.valid) {
        const warnings = validation.warnings?.length ? ` To improve: ${validation.warnings.join(' ')}` : ''
        return { answer: `The template is ready to save.${warnings}`, tags: ['Discussing'] }
      }
      return {
        answer: `The template is not ready yet. ${validation.errors?.join(' ') || 'Check the required fields.'}`,
        tags: ['Review required'],
      }
    }
    return {
      answer: 'Done. The template is updated.',
      tags: ['Applied'],
    }
  }
  if (observation.plan.mode === 'answer' && observation.plan.answer) {
    const blocked = /could not prepare that change/i.test(observation.plan.answer)
    return { answer: observation.plan.answer, tags: blocked ? ['Blocked'] : ['Discussing'] }
  }
  return { answer: 'I can help with that. Tell me what you want to review or change.', tags: ['Discussing'] }
}

async function compose(input: RunInput, observation: ReturnType<typeof observedPayload>): Promise<ComposeResult> {
  const fallback = fallbackCompose(input, observation)
  const sourceReview = isSourceReviewRequest(input)
  const composed = await completeJson({
    prompt: profileEditorComposerInstructions,
    context: {
      user_message: input.message,
      history: historyForModel(input, sourceReview),
      ...(sourceReview ? {} : { visible_template: profileDigest(input) }),
      source_documents: buildSourceContext(input.sources, input.currentSourceIds),
      observation,
    },
    schema: composeSchema,
    schemaName: 'profile_editor_response',
    fallback,
    temperature: 0.25,
    semanticValidator: (value) => !sourceReview || !isUnsafeSourceReviewAnswer(value.answer),
  })
  return sourceReview && isUnsafeSourceReviewAnswer(composed.answer) ? fallback : composed
}

function appliedAnswer(call: ToolCall) {
  if (call.name === 'update_rubric') return 'Done. The scoring parts are in the template. Check them in the Scoring parts tab.'
  if (call.name === 'add_rubric_metric') return 'Done. The scoring part is added and the weights are rebalanced.'
  if (call.name === 'update_judges') return 'Done. The judges are in the template. Check them in the Judges tab, then save.'
  if (call.name === 'add_judge') return 'Done. The judge is added. Check it in the Judges tab, then save.'
  return 'Done. The template is updated.'
}

async function runApprovalDecision(input: RunInput, decision: ApprovalDecision) {
  const registry = registryForSurface(input.surfaceContext)
  if (decision.decision === 'reject') {
    const event: ToolEvent = {
      id: uid('tool'),
      name: decision.request.toolCall.name,
      label: 'Approval rejected',
      status: 'interrupted',
      detail: 'rejected',
    }
    return {
      response: {
        session_id: input.sessionId,
        messages: [assistantMessage('Rejected. Nothing was changed.', ['Discussing'])],
        tool_events: [event],
        sources: input.sources,
        status: 'Discussing' as const,
        approval_required: false,
        approval_requests: [{ ...decision.request, status: 'rejected' as const }],
        applied_patch: null,
        applied_tool: null,
      },
    }
  }

  const execution = await executeApprovedTool({
    call: decision.request.toolCall,
    registry,
    context: { surfaceContext: input.surfaceContext },
  })
  const result = execution.status === 'executed' ? execution.result : null
  const answer = result?.ok
    ? appliedAnswer(decision.request.toolCall)
    : `I could not apply that change. ${result && !result.ok ? result.error : 'Ask me to revise it.'}`
  return {
    response: {
      session_id: input.sessionId,
      messages: [assistantMessage(answer, result?.ok ? ['Applied'] : ['Blocked'])],
      tool_events: [execution.event],
      sources: input.sources,
      status: result?.ok ? 'Applied' as const : 'Blocked' as const,
      approval_required: false,
      approval_requests: [{ ...decision.request, status: result?.ok ? 'approved' as const : 'pending' as const }],
      applied_patch: result?.ok ? result.patch || null : null,
      applied_tool: result?.ok ? decision.request.toolCall.name : null,
    },
  }
}

export async function runProfileEditorAgent(input: RunInput): Promise<RunResponse> {
  if (input.approvalDecision) {
    const { response } = await runApprovalDecision(input, input.approvalDecision)
    return response
  }

  const registry = registryForSurface(input.surfaceContext)
  const sourceReview = isSourceReviewRequest(input)
  const candidatePlan = await plan(input)
  const planned: Plan = enforceSourceReviewReadOnly(sourceReview, candidatePlan)
  const toolCall = planned.mode === 'tool_call' && planned.tool_call
    ? normalizeToolCall(planned.tool_call)
    : null

  if (!toolCall) {
    const composed = await compose(input, observedPayload({
      plan: planned,
      toolCall: null,
      executionStatus: 'none',
    }))
    return {
      session_id: input.sessionId,
      messages: [assistantMessage(composed.answer, composed.tags)],
      tool_events: [],
      sources: input.sources,
      status: composed.tags[0] || 'Discussing',
      approval_required: false,
      approval_requests: [],
      applied_patch: null,
      applied_tool: null,
    }
  }

  const execution = await executeTool({
    call: toolCall,
    registry,
    context: { surfaceContext: input.surfaceContext },
  })

  if (execution.status === 'interrupted') {
    const composed = await compose(input, observedPayload({
      plan: planned,
      toolCall,
      executionStatus: 'interrupted',
      approvalRequest: execution.request,
    }))
    return {
      session_id: input.sessionId,
      messages: [assistantMessage(composed.answer, composed.tags, [execution.request])],
      tool_events: [execution.event],
      sources: input.sources,
      status: 'Needs approval',
      approval_required: true,
      approval_requests: [execution.request],
      applied_patch: null,
      applied_tool: null,
    }
  }

  const composed = await compose(input, observedPayload({
    plan: planned,
    toolCall,
    executionStatus: execution.result.ok ? 'executed' : 'failed',
    toolResult: execution.result,
  }))
  return {
    session_id: input.sessionId,
    messages: [assistantMessage(composed.answer, composed.tags)],
    tool_events: [execution.event],
    sources: input.sources,
    status: composed.tags[0] || 'Discussing',
    approval_required: false,
    approval_requests: [],
    applied_patch: execution.result.ok ? execution.result.patch || null : null,
    applied_tool: execution.result.ok ? toolCall.name : null,
  }
}
