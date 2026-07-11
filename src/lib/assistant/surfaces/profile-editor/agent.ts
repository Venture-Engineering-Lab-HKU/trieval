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

const judgeSchema = z.object({
  custom_judge_id: z.string().nullable().optional(),
  source_judge_id: z.string().nullable().optional(),
  name: z.string(),
  role_label: z.string().default(''),
  title: z.string().default(''),
  firm: z.string().default(''),
  expertise: z.string().default(''),
  years_in_vc: z.string().default(''),
  investment_strategy: z.string().default(''),
  personality: z.string().default(''),
  strictness: z.string().default('3'),
  risk_tolerance: z.string().default('3'),
  experience_level: z.string().default('3'),
  industry_focus: z.string().default(''),
  authoring_mode: z.enum(['form', 'prompt']).default('form'),
  prompt_override: z.string().default(''),
})

const toolCallSchema = z.object({
  name: z.enum([
    'read_profile',
    'update_profile_details',
    'update_rubric',
    'update_evaluator_prompt',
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
  return [
    `Return exactly one valid JSON object for ${schemaName}.`,
    'Do not include markdown fences or prose outside JSON.',
    'Use empty arrays instead of null for list fields.',
  ].join('\n')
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
    response_format: { type: 'json_object' },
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
      const parsed = input.schema.safeParse(candidate)
      if (parsed.success) return parsed.data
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

function requestedCount(message: string) {
  const text = normalizeText(message)
  const digit = text.match(/\b(\d{1,2})\s+(criteria|criterias|metrics|judges|reviewers)\b/)
  if (digit?.[1]) return Number(digit[1])
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
  for (const [word, count] of Object.entries(words)) {
    if (new RegExp(`\\b${word}\\s+(criteria|criterias|metrics|judges|reviewers)\\b`).test(text)) return count
  }
  return null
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
  return {
    id: uid('tool_call'),
    name: call.name as ToolName,
    arguments: args,
  }
}

function fallbackRubric(message: string): ToolCall {
  const count = requestedCount(message) || 5
  const names = [
    'Customer problem and segment clarity',
    'Product differentiation and defensibility',
    'Market opportunity and timing',
    'Traction and demand evidence',
    'Business model and unit economics',
    'Go-to-market strategy',
    'Team execution capability',
  ].slice(0, Math.max(1, Math.min(count, 7)))
  const base = Math.floor(100 / names.length)
  const metrics = names.map((name, index): EvaluationMetric => ({
    id: slug(name, `metric_${index + 1}`),
    name,
    description: `Evaluates ${name.toLowerCase()} using specific evidence from the submitted material.`,
    weight: index === names.length - 1 ? 100 - base * (names.length - 1) : base,
    order: index + 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    subcriteria: [
      {
        id: `${slug(name, `metric_${index + 1}`)}_signal_1`,
        name: 'Visible evidence quality',
        description: 'Claims are supported by concrete visible evidence.',
        weight: 0,
      },
    ],
    evidence_requirements: [],
    score_anchors: [
      { score: 3, label: 'Weak', description: 'Evidence is missing, vague, or not convincing.' },
      { score: 7, label: 'Strong', description: 'Evidence is specific and mostly convincing.' },
      { score: 10, label: 'Excellent', description: 'Evidence is specific, complete, and decision-grade.' },
    ],
    calibration_examples: [],
  }))
  return {
    id: uid('tool_call'),
    name: 'update_rubric',
    arguments: {
      rubricName: 'Evaluation rubric',
      rubricDescription: `${metrics.length} metrics for this profile.`,
      metrics,
      rejectionReasons: '',
    },
  }
}

function fallbackJudges(message: string): ToolCall {
  const count = requestedCount(message) || 3
  const roles = [
    ['Market reviewer', 'Market and demand evidence'],
    ['Product reviewer', 'Product differentiation and usability'],
    ['Business model reviewer', 'Business model and unit economics'],
    ['Execution reviewer', 'Team and operating risk'],
    ['Brand reviewer', 'Positioning and audience fit'],
  ].slice(0, Math.max(1, Math.min(count, 5)))
  return {
    id: uid('tool_call'),
    name: 'update_judges',
    arguments: {
      judges: roles.map(([name, expertise], index) => normalizeJudge({
        name,
        role_label: expertise,
        title: expertise,
        firm: 'Profile-owned reviewer',
        expertise,
        years_in_vc: '',
        investment_strategy: 'Use the active rubric and visible evidence. Call out missing evidence clearly.',
        personality: 'Direct, evidence-led, and practical.',
        strictness: index === 0 ? '4' : '3',
        risk_tolerance: '3',
        experience_level: '4',
        industry_focus: expertise,
        authoring_mode: 'form',
        prompt_override: '',
      }, index)),
    },
  }
}

function fallbackPrompt(): ToolCall {
  return {
    id: uid('tool_call'),
    name: 'update_evaluator_prompt',
    arguments: {
      promptName: 'Evaluator instructions',
      promptDescription: 'Evidence-led scoring prompt for AI judges.',
      promptTemplate: [
        'You are {{judge_name}}, an evaluator reviewing submitted material.',
        '',
        'Score the submission using the rubric below.',
        '',
        '{{criteria_list}}',
        '',
        'Use only visible evidence. Separate evidence from assumptions. If evidence is missing, say what is missing and lower the relevant score. Return concise strengths, concerns, and next actions.',
      ].join('\n'),
      visualPromptTemplate: '',
      guidancePrompt: '',
    },
  }
}

function fallbackPlan(input: RunInput): Plan {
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
  if (!/\b(profile|rubric|judge|judges|prompt|evaluation|evaluate|review|startup|deck|criteria|metric|score|rename|description|purpose)\b/.test(text)) {
    return { mode: 'answer', answer: 'That is outside the profile work here, but I can still answer briefly if you want. I did not change the profile.', tool_call: null }
  }
  if (/\b(think|opinion|review|assess|look at|current|what.*profile|what.*rubric|what.*prompt|what.*judges)\b/.test(text)) {
    return { mode: 'tool_call', answer: '', tool_call: { name: 'read_profile', arguments: {} } }
  }
  const rename = input.message.match(/\b(?:rename|call|name)\s+(?:it|this profile)?\s*(?:to|as)?\s*["“]?([^"”\n.]+)["”]?/i)
  if (rename?.[1]?.trim()) {
    return { mode: 'tool_call', answer: '', tool_call: { name: 'update_profile_details', arguments: { name: rename[1].trim() } } }
  }
  if (/\b(rubric|criteria|criterias|metrics|scoring)\b/.test(text) && /\b(make|create|change|update|improve|revise|finalize|finalise)\b/.test(text)) {
    return { mode: 'tool_call', answer: '', tool_call: fallbackRubric(input.message) }
  }
  if (/\b(prompt|instruction|instructions|evaluator)\b/.test(text) && /\b(make|create|change|update|improve|revise)\b/.test(text)) {
    return { mode: 'tool_call', answer: '', tool_call: fallbackPrompt() }
  }
  if (/\b(judge|judges|reviewer|reviewers|panel)\b/.test(text) && /\b(make|create|change|update|improve|revise|tune|add)\b/.test(text)) {
    return { mode: 'tool_call', answer: '', tool_call: fallbackJudges(input.message) }
  }
  if (/\b(validate|ready|missing|check)\b/.test(text)) {
    return { mode: 'tool_call', answer: '', tool_call: { name: 'validate_profile', arguments: {} } }
  }
  return { mode: 'answer', answer: 'I can help with that. Tell me whether you want a direct opinion, a rubric change, a prompt change, or judge changes.', tool_call: null }
}

function shouldUseDeterministicPlan(input: RunInput, fallback: Plan) {
  const text = normalizeText(input.message)
  if (/^(hi|hello|hey|yo|how are you|how are you doing|what's up|whats up)\??$/.test(text)) return true
  if (/\b(what can you do|give me your intro|introduce yourself|who are you)\b/.test(text)) return true
  if (!/\b(profile|rubric|judge|judges|prompt|evaluation|evaluate|review|startup|deck|criteria|metric|score|rename|description|purpose)\b/.test(text)) return true
  if (fallback.mode === 'tool_call' && (
    fallback.tool_call?.name === 'read_profile' ||
    fallback.tool_call?.name === 'validate_profile' ||
    fallback.tool_call?.name === 'update_profile_details'
  )) return true
  return false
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

async function plan(input: RunInput): Promise<Plan> {
  const fallback = fallbackPlan(input)
  if (shouldUseDeterministicPlan(input, fallback)) return fallback

  return completeJson({
    prompt: profileEditorPlannerInstructions,
    context: {
      user_message: input.message,
      history: input.history.slice(-8),
      visible_profile: profileDigest(input),
      allowed_tools: input.surfaceContext.allowedTools || [],
      pending_approvals: input.surfaceContext.pendingApprovals || [],
      source_summaries: input.sources.map((source) => ({
        name: source.name,
        summary: source.summary,
        excerpt: source.text_excerpt?.slice(0, 1000),
      })),
    },
    schema: planSchema,
    schemaName: 'profile_editor_plan',
    fallback,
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
  if (observation.execution_status === 'interrupted') {
    return {
      answer: 'I prepared the change. Review it before applying it to the profile.',
      tags: ['Needs approval'],
    }
  }
  if (observation.execution_status === 'failed') {
    return {
      answer: 'I could not apply that change. Review the issue and ask me to revise it.',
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
    return {
      answer: 'Done. I applied the change to the editor.',
      tags: ['Applied'],
    }
  }
  if (observation.plan.mode === 'answer' && observation.plan.answer) {
    return { answer: observation.plan.answer, tags: ['Discussing'] }
  }
  return { answer: 'I can help with that. Tell me what you want to review or change.', tags: ['Discussing'] }
}

async function compose(input: RunInput, observation: ReturnType<typeof observedPayload>): Promise<ComposeResult> {
  const fallback = fallbackCompose(input, observation)
  return completeJson({
    prompt: profileEditorComposerInstructions,
    context: {
      user_message: input.message,
      history: input.history.slice(-8),
      visible_profile: profileDigest(input),
      observation,
    },
    schema: composeSchema,
    schemaName: 'profile_editor_response',
    fallback,
    temperature: 0.25,
  })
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
  const planned = await plan(input)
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
