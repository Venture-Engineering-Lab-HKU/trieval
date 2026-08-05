import { profileFromSurface } from '@/lib/assistant/surfaces/profile-editor/adapter'
import { validatePatch, validateProfile } from '@/lib/assistant/surfaces/profile-editor/validators'
import { failure, patch, success } from '@/lib/assistant/tools/results'
import type { ToolDefinition } from '@/lib/assistant/tools/types'
import type { ProfileJudge } from '@/lib/assistant/runtime/state'
import type { EvaluationMetric, EvaluationSubcriterion } from '@/lib/types'

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function number(value: unknown, fallback: number) {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(parsed) ? parsed : fallback
}

function slug(value: string, fallback: string) {
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return /^[a-z]/.test(normalized) ? normalized : fallback
}

function roundWeight(value: number) {
  return Math.round(value * 100) / 100
}

function metricSource(args: Record<string, unknown>) {
  const metric = args.metric
  return metric && typeof metric === 'object'
    ? metric as Record<string, unknown>
    : args
}

function judgeSource(args: Record<string, unknown>) {
  const judge = args.judge
  return judge && typeof judge === 'object'
    ? judge as Record<string, unknown>
    : args
}

function normalizeSubcriteria(value: unknown, metricId: string): EvaluationSubcriterion[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item, index): EvaluationSubcriterion | null => {
      if (!item || typeof item !== 'object') return null
      const candidate = item as Record<string, unknown>
      const name = text(candidate.name)
      if (!name) return null
      return {
        id: text(candidate.id) || `${metricId}_signal_${index + 1}`,
        name,
        description: text(candidate.description) || name,
        weight: number(candidate.weight, 0),
      }
    })
    .filter((item): item is EvaluationSubcriterion => Boolean(item))
}

function normalizeMetric(value: Record<string, unknown>, index: number): EvaluationMetric | null {
  const name = text(value.name)
  if (!name) return null
  const id = text(value.id) || slug(name, `metric_${index + 1}`)
  return {
    id,
    name,
    description: text(value.description) || `Evaluates ${name.toLowerCase()} using visible evidence from the submitted material.`,
    weight: number(value.weight, 0),
    order: index + 1,
    min_score: number(value.min_score, 1),
    max_score: number(value.max_score, 10),
    score_step: number(value.score_step, 0.1),
    subcriteria: normalizeSubcriteria(value.subcriteria, id),
    evidence_requirements: Array.isArray(value.evidence_requirements)
      ? value.evidence_requirements.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [],
    score_anchors: [
      { score: 3, label: 'Weak', description: 'Evidence is missing, vague, or not connected to this metric.' },
      { score: 7, label: 'Strong', description: 'Evidence is specific and mostly supports this metric.' },
      { score: 10, label: 'Excellent', description: 'Evidence is specific, convincing, and directly supports the evaluation decision.' },
    ],
    calibration_examples: [],
  }
}

function rebalanceWithAddedMetric(currentMetrics: EvaluationMetric[], metric: EvaluationMetric) {
  if (currentMetrics.length === 0) return [{ ...metric, weight: 100, order: 1 }]

  const requestedWeight = metric.weight > 0 && metric.weight < 100
    ? metric.weight
    : 100 / (currentMetrics.length + 1)
  const addedWeight = roundWeight(requestedWeight)
  const availableWeight = 100 - addedWeight
  const existingTotal = currentMetrics.reduce((sum, item) => sum + (Number(item.weight) || 0), 0) || currentMetrics.length
  const scaled = currentMetrics.map((item, index) => {
    const baseWeight = existingTotal === currentMetrics.length && !Number(item.weight)
      ? 1
      : Number(item.weight) || 0
    return {
      ...item,
      weight: roundWeight((baseWeight / existingTotal) * availableWeight),
      order: index + 1,
    }
  })
  const scaledTotal = scaled.reduce((sum, item) => sum + item.weight, 0)
  return [
    ...scaled,
    {
      ...metric,
      weight: roundWeight(100 - scaledTotal),
      order: scaled.length + 1,
    },
  ]
}

function normalizeJudge(value: Record<string, unknown>, index: number): ProfileJudge | null {
  const name = text(value.name)
  if (!name) return null
  const role = text(value.role_label) || text(value.title) || text(value.expertise) || `Reviewer ${index + 1}`
  return {
    custom_judge_id: text(value.custom_judge_id) || null,
    source_judge_id: text(value.source_judge_id) || null,
    name,
    role_label: role,
    title: text(value.title) || role,
    firm: text(value.firm) || 'Profile-owned reviewer',
    expertise: text(value.expertise) || role,
    years_in_vc: text(value.years_in_vc),
    investment_strategy: text(value.investment_strategy) || 'Use the active rubric and visible evidence. Call out missing evidence clearly.',
    personality: text(value.personality) || 'Clear, evidence-led, and practical.',
    strictness: text(value.strictness) || '3',
    risk_tolerance: text(value.risk_tolerance) || '3',
    experience_level: text(value.experience_level) || '3',
    industry_focus: text(value.industry_focus) || text(value.expertise) || role,
    authoring_mode: value.authoring_mode === 'prompt' ? 'prompt' : 'form',
    prompt_override: text(value.prompt_override),
  }
}

export const profileEditorTools: ToolDefinition[] = [
  {
    name: 'read_profile',
    label: 'Read profile',
    description: 'Read the current visible profile editor state.',
    execute: (_args, context) => success({ data: profileFromSurface(context.surfaceContext) }),
  },
  {
    name: 'update_profile_details',
    label: 'Update profile details',
    description: 'Update low-risk profile fields: name, description, and purpose.',
    execute: (args) => {
      const nextPatch = {
        ...(text(args.name) ? { name: text(args.name) } : {}),
        ...(text(args.description) ? { description: text(args.description) } : {}),
        ...(text(args.purpose) ? { purpose: text(args.purpose) } : {}),
      }
      if (!Object.keys(nextPatch).length) return failure('No profile detail fields were provided.')
      return patch(nextPatch, 'Profile details updated.')
    },
  },
  {
    name: 'add_rubric_metric',
    label: 'Add rubric metric',
    description: 'Add one rubric metric to the current profile rubric after human approval.',
    execute: (args, context) => {
      const profile = profileFromSurface(context.surfaceContext)
      if (!profile) return failure('No profile is visible to update.')

      const nextMetric = normalizeMetric(metricSource(args), profile.metrics.length)
      if (!nextMetric) return failure('A rubric metric name is required.')
      const duplicate = profile.metrics.some((metric) => metric.name.trim().toLowerCase() === nextMetric.name.trim().toLowerCase())
      if (duplicate) return failure(`Rubric already includes a metric named ${nextMetric.name}.`)

      const metrics = rebalanceWithAddedMetric(profile.metrics, nextMetric)
      const errors = validatePatch({ metrics })
      if (errors.length) return failure(errors.join(' '))
      return patch({ metrics }, `${nextMetric.name} added to the rubric.`)
    },
  },
  {
    name: 'update_rubric',
    label: 'Update rubric',
    description: 'Replace the profile rubric after human approval.',
    execute: (args) => {
      const nextPatch = {
        rubricName: text(args.rubricName) || 'Evaluation rubric',
        rubricDescription: text(args.rubricDescription),
        metrics: Array.isArray(args.metrics) ? args.metrics : [],
        rejectionReasons: text(args.rejectionReasons),
      }
      const errors = validatePatch(nextPatch)
      if (errors.length) return failure(errors.join(' '))
      return patch(nextPatch, 'Rubric updated.')
    },
  },
  {
    name: 'update_evaluator_prompt',
    label: 'Update evaluator prompt',
    description: 'Replace evaluator prompt fields after human approval.',
    execute: (args, context) => {
      const profile = profileFromSurface(context.surfaceContext)
      if (!profile) return failure('No profile is visible to update.')
      const nextPatch = {
        promptName: text(args.promptName) || profile.promptName || 'Evaluator instructions',
        promptDescription: typeof args.promptDescription === 'string'
          ? text(args.promptDescription)
          : profile.promptDescription,
        promptTemplate: text(args.promptTemplate),
        visualPromptTemplate: typeof args.visualPromptTemplate === 'string'
          ? text(args.visualPromptTemplate)
          : profile.visualPromptTemplate,
        guidancePrompt: typeof args.guidancePrompt === 'string'
          ? text(args.guidancePrompt)
          : profile.guidancePrompt,
      }
      const errors = validatePatch(nextPatch)
      if (errors.length) return failure(errors.join(' '))
      return patch(nextPatch, 'Evaluator prompt updated.')
    },
  },
  {
    name: 'add_judge',
    label: 'Add judge',
    description: 'Add one judge to the current profile judge group after human approval.',
    execute: (args, context) => {
      const profile = profileFromSurface(context.surfaceContext)
      if (!profile) return failure('No profile is visible to update.')

      const nextJudge = normalizeJudge(judgeSource(args), profile.judges.length)
      if (!nextJudge) return failure('A judge name is required.')
      const duplicate = profile.judges.some((judge) => judge.name.trim().toLowerCase() === nextJudge.name.trim().toLowerCase())
      if (duplicate) return failure(`Judge group already includes a judge named ${nextJudge.name}.`)

      const judges = [...profile.judges, nextJudge]
      const errors = validatePatch({ judges })
      if (errors.length) return failure(errors.join(' '))
      return patch({ judges }, `${nextJudge.name} added to the judge group.`)
    },
  },
  {
    name: 'update_judges',
    label: 'Update judges',
    description: 'Replace the profile judge group after human approval.',
    execute: (args) => {
      const nextPatch = {
        judges: Array.isArray(args.judges) ? args.judges : [],
      }
      const errors = validatePatch(nextPatch)
      if (errors.length) return failure(errors.join(' '))
      if (!nextPatch.judges.length) return failure('Judge group cannot be empty.')
      return patch(nextPatch, 'Judge group updated.')
    },
  },
  {
    name: 'validate_profile',
    label: 'Validate profile',
    description: 'Validate the current visible profile editor state.',
    execute: (_args, context) => success({ data: validateProfile(profileFromSurface(context.surfaceContext)) }),
  },
]
