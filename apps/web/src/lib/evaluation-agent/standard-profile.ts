import type {
  EvaluationProfile as StandardEvaluationProfile,
  ProfileCalibrationExample,
  ProfileDimension,
  ProfileJudge,
  ProfileScoreAnchor,
  ProfileSubcriterion,
  StandardEvaluationRun,
} from '@trieval/evaluation-contracts'
import type {
  EvaluationCalibrationExample,
  EvaluationMetric,
  EvaluationProfile,
  EvaluationScoreAnchor,
  EvaluationSubcriterion,
  Judge,
} from '@/lib/types'

export type StoredEvaluationProfileConfig = Partial<Pick<
  StandardEvaluationProfile,
  | 'version'
  | 'read_only'
  | 'evaluator_instructions'
  | 'default_output_fields'
  | 'guidance'
  | 'assumptions'
  | 'preferred_model'
  | 'preferred_reasoning_effort'
  | 'source_pack_id'
>>

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function number(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function subcriterionFromMetric(item: EvaluationSubcriterion, index: number): ProfileSubcriterion {
  return {
    subcriterion_id: item.id || `signal_${index + 1}`,
    name: item.name,
    description: item.description,
    weight: number(item.weight, 0),
  }
}

function anchorFromMetric(item: EvaluationScoreAnchor): ProfileScoreAnchor {
  return {
    score: number(item.score, 0),
    label: item.label,
    description: item.description,
  }
}

function calibrationFromMetric(item: EvaluationCalibrationExample): ProfileCalibrationExample {
  return {
    label: item.label,
    example: item.summary || item.evidence || '',
    expected_score: number(item.score, 0),
    reasoning: item.notes || item.evidence || '',
  }
}

export function metricToProfileDimension(metric: EvaluationMetric, index: number): ProfileDimension {
  return {
    dimension_id: metric.id || `dimension_${index + 1}`,
    name: metric.name,
    description: metric.description,
    weight: number(metric.weight, 0),
    score_min: number(metric.min_score, 1),
    score_max: number(metric.max_score, 10),
    score_step: number(metric.score_step, 0.1),
    subcriteria: (metric.subcriteria || []).map(subcriterionFromMetric),
    evidence_requirements: stringArray(metric.evidence_requirements),
    score_anchors: (metric.score_anchors || []).map(anchorFromMetric),
    order: number(metric.order, index + 1),
    calibration_examples: (metric.calibration_examples || []).map(calibrationFromMetric),
  }
}

export function judgeToStandardProfileJudge(judge: Partial<Judge> & { judge_id: string; name: string }, index: number): ProfileJudge {
  return {
    judge_id: judge.judge_id,
    name: judge.name,
    role: judge.role_label || judge.title || `Judge ${index + 1}`,
    expertise: judge.expertise || '',
    personality: judge.personality || '',
    strictness: number(judge.traits?.strictness, 3),
    risk_tolerance: number(judge.traits?.risk_tolerance, 3),
    title: judge.title || '',
    firm: judge.firm || '',
    years_experience: judge.years_in_vc == null ? '' : String(judge.years_in_vc),
    investment_strategy: judge.investment_strategy || '',
    industry_focus: (judge.traits?.industry_focus || []).join(', '),
    experience_level: number(judge.traits?.experience_level, 3),
    prompt_override: judge.traits?.prompt_override || '',
    role_label: judge.role_label || '',
    authoring_mode: judge.traits?.authoring_mode || 'form',
  }
}

export function toStandardEvaluationProfile(input: {
  profile: EvaluationProfile
  metrics: EvaluationMetric[]
  judges: Array<Partial<Judge> & { judge_id: string; name: string }>
  prompt?: {
    name?: string | null
    description?: string | null
    prompt_template?: string | null
    visual_prompt_template?: string | null
    guidance_prompt?: string | null
  } | null
  rubric?: { name?: string | null; description?: string | null; rejection_reasons?: string[] | null } | null
  config?: StoredEvaluationProfileConfig | null
}): StandardEvaluationProfile {
  const config = object(input.config)
  const prompt = input.prompt || {}
  const rubric = input.rubric || {}
  const evaluatorInstructions = text(config.evaluator_instructions, text(prompt.guidance_prompt))

  return {
    profile_id: input.profile.profile_id,
    name: input.profile.name,
    purpose: input.profile.purpose || '',
    version: number(config.version, 1),
    read_only: Boolean(config.read_only) || input.profile.source_type === 'system',
    dimensions: input.metrics.map(metricToProfileDimension),
    judges: input.judges.map(judgeToStandardProfileJudge),
    evaluator_instructions: evaluatorInstructions,
    default_output_fields: stringArray(config.default_output_fields).length > 0
      ? stringArray(config.default_output_fields)
      : ['score'],
    description: input.profile.description || '',
    guidance: text(config.guidance, text(prompt.guidance_prompt)),
    assumptions: stringArray(config.assumptions),
    preferred_model: typeof config.preferred_model === 'string' ? config.preferred_model : null,
    preferred_reasoning_effort: typeof config.preferred_reasoning_effort === 'string'
      ? config.preferred_reasoning_effort
      : null,
    source_pack_id: typeof config.source_pack_id === 'string' ? config.source_pack_id : null,
    rubric_name: text(rubric.name, `${input.profile.name} rubric`),
    rubric_description: text(rubric.description),
    rejection_reasons: stringArray(rubric.rejection_reasons),
    prompt_name: text(prompt.name, `${input.profile.name} instructions`),
    prompt_description: text(prompt.description),
    prompt_template: text(prompt.prompt_template),
    visual_prompt_template: text(prompt.visual_prompt_template),
    guidance_prompt: text(prompt.guidance_prompt),
  }
}

export function normalizeStandardProfileConfig(value: unknown): StoredEvaluationProfileConfig {
  const config = object(value)
  return {
    version: number(config.version, 1),
    read_only: Boolean(config.read_only),
    evaluator_instructions: text(config.evaluator_instructions),
    default_output_fields: stringArray(config.default_output_fields),
    guidance: text(config.guidance),
    assumptions: stringArray(config.assumptions),
    preferred_model: typeof config.preferred_model === 'string' ? config.preferred_model : null,
    preferred_reasoning_effort: typeof config.preferred_reasoning_effort === 'string'
      ? config.preferred_reasoning_effort
      : null,
    source_pack_id: typeof config.source_pack_id === 'string' ? config.source_pack_id : null,
  }
}

export function normalizeStandardEvaluationRun(value: unknown): StandardEvaluationRun | null {
  const input = object(value)
  const profileVersionId = text(input.profile_version_id)
  if (!profileVersionId) return null

  const executionEngine = input.execution_engine === 'OpenAI'
    ? 'OpenAI'
    : input.execution_engine === 'DeepSeek'
      ? 'DeepSeek'
      : input.execution_engine === 'Groq'
        ? 'Groq'
        : input.execution_engine === 'Gemini'
          ? 'Gemini'
          : input.execution_engine === 'Claude'
            ? 'Claude'
            : input.execution_engine === 'Antigravity'
              ? 'Antigravity'
              : 'Codex'
  const evaluationMode = input.evaluation_mode === 'detailed' ? 'detailed' : 'efficient'
  const documentRepresentation = input.document_representation === 'text_linear'
    || input.document_representation === 'page_images'
    || input.document_representation === 'ocr_text_plus_images'
    ? input.document_representation
    : 'hybrid_text_plus_images'
  const positiveInteger = (candidate: unknown, fallback: number, max: number) => {
    const parsed = Number(candidate)
    return Number.isFinite(parsed) ? Math.min(max, Math.max(1, Math.round(parsed))) : fallback
  }
  const nonNegativeInteger = (candidate: unknown, fallback: number, max: number) => {
    const parsed = Number(candidate)
    return Number.isFinite(parsed) ? Math.min(max, Math.max(0, Math.round(parsed))) : fallback
  }
  const requestedOutputFields = stringArray(input.requested_output_fields)

  return {
    protocol_kind: 'standard',
    profile_version_id: profileVersionId,
    execution_engine: executionEngine,
    selected_dimension_ids: stringArray(input.selected_dimension_ids),
    selected_judge_ids: stringArray(input.selected_judge_ids),
    reviewer_count: nonNegativeInteger(input.reviewer_count, 3, 20),
    repetitions: positiveInteger(input.repetitions, 1, 20),
    evaluation_mode: evaluationMode,
    requested_output_fields: Array.from(new Set(['score', ...requestedOutputFields])),
    custom_output_instruction: typeof input.custom_output_instruction === 'string'
      ? input.custom_output_instruction.trim() || null
      : null,
    concurrency: positiveInteger(input.concurrency, 1, 20),
    document_representation: documentRepresentation,
  }
}
