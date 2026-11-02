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
import { profileFromSurface } from '@/lib/assistant/surfaces/profile-editor/adapter'
import {
  buildSourceContext,
  enforceSourceReviewReadOnly,
  isSourceReviewRequest,
  isUnsafeSourceReviewAnswer,
  safeSourceReviewFallback,
} from '@/lib/assistant/surfaces/profile-editor/guardrails'
import {
  profileEditorComposerInstructions,
  profileEditorPlannerInstructions,
  type PromptSpec,
} from '@/lib/assistant/surfaces/profile-editor/instructions'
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

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch {
    const fenced = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
    if (fenced?.[1]) return JSON.parse(fenced[1])
    const objectMatch = content.match(/\{[\s\S]*\}/)
    if (objectMatch) return JSON.parse(objectMatch[0])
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
      'When the user confirms a previously discussed change, rebuild the complete tool arguments from history, source_documents, and visible_profile. Never return empty content because the prior proposal was written in prose.',
      'For requests to add one rubric/criterion/metric, including references like "that rubric" or "the rubric you recommended", use add_rubric_metric with arguments.metric.',
      'For requests to add one judge/reviewer/persona, use add_judge with arguments.judge.',
      'For full rubric replacement, use update_rubric with the complete replacement metrics array.',
      'For full judge group replacement, use update_judges with the complete replacement judges array.',
      'update_rubric arguments shape:',
      '{"rubricName":"specific rubric name","rubricDescription":"purpose and scope","metrics":[{"id":"stable_snake_case_id","name":"criterion name","description":"specific evidence-based criterion description","weight":40,"order":1,"min_score":1,"max_score":10,"score_step":0.1,"subcriteria":[{"id":"stable_subcriterion_id","name":"observable signal","description":"what the evaluator checks","weight":50}],"evidence_requirements":["specific visible evidence requirement"]}],"rejectionReasons":"optional profile-level failure guidance"}',
      'For update_rubric, metrics must contain every replacement criterion, weights must be JSON numbers totaling 100, and the array must never be empty.',
      'add_rubric_metric arguments shape: {"metric":{"id":"stable_snake_case_id","name":"criterion name","description":"specific evidence-based criterion description","weight":20,"order":3,"min_score":1,"max_score":10,"score_step":0.1,"subcriteria":[{"id":"signal_id","name":"observable signal","description":"what the evaluator checks","weight":50}],"evidence_requirements":["specific visible evidence requirement"]}}.',
      'Judge object shape:',
      '{"name":"specific judge name","role_label":"distinct panel responsibility","title":"role or professional title","firm":"relevant background or organization","expertise":"detailed domain expertise","years_in_vc":"numeric experience string","investment_strategy":"detailed evaluation priorities, evidence standards, rewards, and penalties","personality":"multi-sentence role-specific behavior and feedback style","strictness":"1-5","risk_tolerance":"1-5","experience_level":"1-5","industry_focus":"comma-separated domain focus","authoring_mode":"prompt","prompt_override":"substantial judge-specific mandate, evidence hierarchy, scoring rules, boundaries, and feedback instructions"}',
      'For update_judges, judges must contain every replacement judge, each judge must use the complete judge shape, personalities must be behavioral rather than adjective lists, advanced prompts must be substantial, and the array must never be empty.',
      'For update_evaluator_prompt, arguments.promptTemplate must be a complete reusable template containing: {{judge_name}}, {{judge_title}}, {{judge_expertise}}, {{judge_personality}}, {{judge_investment_strategy}}, {{judge_prompt}}, {{criteria_list}}, {{deck_content}}, {{guidance_prompt}}, and {{example_scores_json}}.',
      'update_evaluator_prompt arguments shape: {"promptName":"specific prompt name","promptDescription":"purpose and scope","promptTemplate":"complete production evaluator template","visualPromptTemplate":"optional visual analysis instructions","guidancePrompt":"profile-wide guidance"}.',
      'Use {{judge_prompt}} for the assigned judge custom prompt. Do not replace runtime placeholders with made-up judge details.',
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

const GROQ_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
] as const

async function callGroq<T>(input: CompleteJsonInput<T>, model: string) {
  const { default: Groq } = await import('groq-sdk')
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const response = await groq.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: input.prompt.system },
      { role: 'user', content: `${renderContext(input.context)}\n\n${jsonInstruction(input.schemaName)}` },
    ],
    temperature: input.temperature ?? 0.2,
    max_tokens: 4500,
  })
  const content = response.choices[0]?.message?.content
  if (!content) throw new Error('Groq returned no content')
  return parseJson(content)
}

async function completeJson<T>(input: CompleteJsonInput<T>): Promise<T> {
  if (!process.env.GROQ_API_KEY) return input.fallback

  const configured = process.env.WORKSPACE_ASSISTANT_GROQ_MODEL?.trim()
  const models = GROQ_MODELS.some((model) => model === configured)
    ? [configured as typeof GROQ_MODELS[number], ...GROQ_MODELS.filter((model) => model !== configured)]
    : [...GROQ_MODELS]

  for (const [index, model] of models.entries()) {
    try {
      const candidate = await withOpikSpan({
        name: 'assistant.llm.structured_output',
        type: 'llm',
        provider: 'groq',
        model,
        input: {
          prompt: { name: input.prompt.name, version: input.prompt.version },
          schema_name: input.schemaName,
          runtime_context: summarizeContext(input.context),
        },
        metadata: {
          prompt_name: input.prompt.name,
          prompt_version: input.prompt.version,
          schema_name: input.schemaName,
          attempt_index: index + 1,
        },
        output: (value) => ({ schema_name: input.schemaName, parsed: value }),
      }, () => callGroq(input, model))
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
      description: item.description || item.name,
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
  return {
    custom_judge_id: judge.custom_judge_id || null,
    source_judge_id: judge.source_judge_id || null,
    name: judge.name || `Judge ${index + 1}`,
    role_label: judge.role_label || judge.title || `Reviewer ${index + 1}`,
    title: judge.title || judge.role_label || `Reviewer ${index + 1}`,
    firm: judge.firm || 'Profile-owned reviewer',
    expertise: judge.expertise || judge.role_label || 'Evaluation reviewer',
    years_in_vc: judge.years_in_vc || '',
    investment_strategy: judge.investment_strategy || 'Use the active rubric and visible evidence. Call out missing evidence clearly.',
    personality: judge.personality || 'Clear, evidence-led, and practical.',
    strictness: judge.strictness || '3',
    risk_tolerance: judge.risk_tolerance || '3',
    experience_level: judge.experience_level || '3',
    industry_focus: judge.industry_focus || judge.expertise || '',
    authoring_mode: judge.authoring_mode || 'form',
    prompt_override: judge.prompt_override || '',
  }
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

function deterministicPlan(input: RunInput): Plan | null {
  const text = normalizeText(input.message)
  if (/^(hi|hello|hey|yo)$/.test(text)) {
    return { mode: 'answer', answer: 'Hi. I can help review or edit this profile, including the rubric, evaluator prompt, and judges.', tool_call: null }
  }
  if (/^(how are you|how are you doing|what's up|whats up)\??$/.test(text)) {
    return { mode: 'answer', answer: 'I am doing fine. What would you like to work on?', tool_call: null }
  }
  if (/\b(what can you do|give me your intro|introduce yourself|who are you)\b/.test(text)) {
    return { mode: 'answer', answer: 'I am Trieval Scout. In this profile editor, I can discuss the setup, review the current profile, and help prepare rubric, evaluator prompt, or judge changes for your approval.', tool_call: null }
  }
  if (isSourceReviewRequest(input)) return null
  if (/\b(think|opinion|review|assess|look at|current|what.*profile|what.*rubric|what.*rubrics|what.*criteria|what.*metric|what.*prompt|what.*judges|read|show|summarize|summarise)\b/.test(text)) {
    return { mode: 'tool_call', answer: '', tool_call: { name: 'read_profile', arguments: {} } }
  }
  return null
}

function plannerUnavailablePlan(): Plan {
  return {
    mode: 'answer',
    answer: 'I cannot safely plan that change because the LLM planner is unavailable or returned an invalid plan. I did not change the profile.',
    tool_call: null,
  }
}

function profileDigest(input: RunInput) {
  const profile = profileFromSurface(input.surfaceContext)
  if (!profile) return 'No visible profile.'
  return {
    name: profile.name,
    description: profile.description,
    purpose: profile.purpose,
    rubricName: profile.rubricName,
    metricCount: profile.metrics.length,
    metrics: profile.metrics.map((metric) => ({
      name: metric.name,
      description: metric.description,
      weight: metric.weight,
      signals: metric.subcriteria?.map((item) => item.name) || [],
    })),
    promptName: profile.promptName,
    promptTemplate: profile.promptTemplate,
    judgeCount: profile.judges.length,
    judges: profile.judges.map((judge) => ({
      name: judge.name,
      role: judge.role_label || judge.title,
      expertise: judge.expertise,
    })),
  }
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
      ...(sourceReview ? {} : { visible_profile: profileDigest(input) }),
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
      && !/llm planner is unavailable|invalid plan|cannot safely plan/i.test(observation.plan.answer)
      && !isUnsafeSourceReviewAnswer(observation.plan.answer)) {
      return { answer: observation.plan.answer, tags: ['Discussing'] }
    }
    return { answer: safeSourceReviewFallback(input.sources), tags: ['Review required'] }
  }
  if (observation.execution_status === 'interrupted') {
    return {
      answer: 'I prepared the change. Review it before applying it to the profile.',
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
    if (!profile) return { answer: 'I cannot see a profile to review.', tags: ['Blocked'] }
    if (/\brubric|criteria|metric/.test(normalizeText(input.message))) {
      return {
        answer: `The rubric is directionally useful, but it needs sharper evidence guidance. It has ${profile.metrics.length} metric${profile.metrics.length === 1 ? '' : 's'}; the strongest setup will make each metric tell judges exactly what evidence to look for and how to score weak versus strong support.`,
        tags: ['Discussing'],
      }
    }
    return {
      answer: `This profile is a workable start. It has ${profile.metrics.length} rubric metric${profile.metrics.length === 1 ? '' : 's'} and ${profile.judges.length} judge${profile.judges.length === 1 ? '' : 's'}. I would focus next on making the rubric descriptions more evidence-specific and checking that the evaluator prompt is tailored to the actual material you want reviewed.`,
      tags: ['Discussing'],
    }
  }
  if (observation.execution_status === 'executed') {
    if (observation.tool_call?.name === 'validate_profile') {
      const result = observation.tool_result && typeof observation.tool_result === 'object'
        ? observation.tool_result as { data?: { valid?: boolean; errors?: string[]; warnings?: string[] } }
        : null
      const validation = result?.data
      if (!validation) return { answer: 'I checked the profile, but no validation result was returned.', tags: ['Review required'] }
      if (validation.valid) {
        const warnings = validation.warnings?.length ? ` Warnings: ${validation.warnings.join(' ')}` : ''
        return { answer: `The profile passes validation.${warnings}`, tags: ['Discussing'] }
      }
      return {
        answer: `The profile is not ready yet. ${validation.errors?.join(' ') || 'Review the required fields.'}`,
        tags: ['Review required'],
      }
    }
    return {
      answer: 'Done. I applied the change to the editor.',
      tags: ['Applied'],
    }
  }
  if (observation.plan.mode === 'answer' && observation.plan.answer) {
    const blocked = /llm planner is unavailable|invalid plan|cannot safely plan/i.test(observation.plan.answer)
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
      ...(sourceReview ? {} : { visible_profile: profileDigest(input) }),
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
        messages: [assistantMessage('Rejected. I did not change the profile.', ['Discussing'])],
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
    ? 'Approved and applied. The editor has been updated.'
    : `I could not apply the approved change. ${result && !result.ok ? result.error : 'Try revising it.'}`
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
