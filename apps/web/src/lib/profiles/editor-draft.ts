import type { EvaluationMetric, EvaluationSubcriterion } from '@/lib/types'
import { DEFAULT_EVALUATOR_PROMPT_TEMPLATE } from '@/lib/evaluation/prompt-template'
import type { EvaluationProfile, ProfilesPayload, ProfileDraft, ProfileJudgeDraft, RawCustomJudge, RawSystemJudge } from './editor-contracts'

export { orderedMetrics, metricWeightTotal as weightTotal, linesToList as lines } from './rubric-draft'

function traitsObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function oneToFive(value: unknown, fallback = 3) {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return String(fallback)
  return String(Math.min(5, Math.max(1, Math.round(parsed))))
}

function listToLine(value: unknown, fallback = '') {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).join(', ')
  }
  return typeof value === 'string' ? value : fallback
}

export function cloneMetrics(metrics: EvaluationMetric[]) {
  return metrics.map((metric, index) => ({
    ...metric,
    order: metric.order ?? index + 1,
    subcriteria: Array.isArray(metric.subcriteria)
      ? metric.subcriteria.map((item) => ({ ...item }))
      : [],
    score_anchors: Array.isArray(metric.score_anchors)
      ? metric.score_anchors.map((item) => ({ ...item }))
      : [],
    calibration_examples: Array.isArray(metric.calibration_examples)
      ? metric.calibration_examples.map((item) => ({ ...item }))
      : [],
    evidence_requirements: Array.isArray(metric.evidence_requirements)
      ? [...metric.evidence_requirements]
      : [],
  }))
}

export function starterMetric(): EvaluationMetric {
  return {
    id: `criterion_${Date.now()}`,
    name: 'Main metric',
    description: 'Describe what this profile should evaluate.',
    weight: 100,
    order: 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    subcriteria: [],
    score_anchors: [],
    calibration_examples: [],
    evidence_requirements: [],
  }
}

export function blankJudge(index: number): ProfileJudgeDraft {
  return {
    name: `Judge ${index + 1}`,
    role_label: '',
    title: '',
    firm: '',
    expertise: '',
    years_in_vc: '',
    investment_strategy: '',
    personality: '',
    strictness: '3',
    risk_tolerance: '3',
    experience_level: '3',
    industry_focus: '',
    authoring_mode: 'form',
    prompt_override: '',
  }
}

export function officialTemplateToJudge(template: RawSystemJudge): ProfileJudgeDraft {
  const traits = traitsObject(template.traits)
  return {
    source_judge_id: template.judge_id,
    name: template.name ? `${template.name} style judge` : 'New judge',
    role_label: template.role_label || '',
    title: template.title || '',
    firm: template.firm || '',
    expertise: template.expertise || '',
    years_in_vc: template.years_in_vc == null ? '' : String(template.years_in_vc),
    investment_strategy: template.investment_strategy || '',
    personality: template.personality || '',
    strictness: oneToFive(traits.strictness),
    risk_tolerance: oneToFive(traits.risk_tolerance),
    experience_level: oneToFive(traits.experience_level),
    industry_focus: listToLine(traits.industry_focus, template.expertise || ''),
    authoring_mode: 'form',
    prompt_override: '',
  }
}

export function customJudgeToDraft(judge: RawCustomJudge, index: number): ProfileJudgeDraft {
  const traits = traitsObject(judge.traits)
  return {
    custom_judge_id: judge.custom_judge_id,
    source_judge_id: judge.source_judge_id || null,
    name: judge.name || `Judge ${index + 1}`,
    role_label: judge.role_label || '',
    title: judge.title || '',
    firm: judge.firm || '',
    expertise: judge.expertise || '',
    years_in_vc: judge.years_in_vc == null ? '' : String(judge.years_in_vc),
    investment_strategy: judge.investment_strategy || '',
    personality: judge.personality || '',
    strictness: oneToFive(traits.strictness),
    risk_tolerance: oneToFive(traits.risk_tolerance),
    experience_level: oneToFive(traits.experience_level),
    industry_focus: listToLine(traits.industry_focus, judge.expertise || ''),
    authoring_mode: judge.authoring_mode === 'prompt' ? 'prompt' : 'form',
    prompt_override: judge.prompt_override || (typeof traits.prompt_override === 'string' ? traits.prompt_override : ''),
  }
}

export function slug(value: string, fallback: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return normalized || fallback
}

export function subcriteriaToLines(items?: EvaluationSubcriterion[]) {
  return (items || [])
    .map((item) => item.description ? `${item.name}: ${item.description}` : item.name)
    .join('\n')
}

export function linesToSubcriteria(value: string): EvaluationSubcriterion[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [name, ...descriptionParts] = line.split(':')
      return {
        id: slug(name, `signal_${index + 1}`),
        name: name.trim(),
        description: descriptionParts.join(':').trim(),
        weight: 0,
      }
    })
}

export function findSystemRubric(payload: ProfilesPayload) {
  return payload.rubrics.find((rubric) => rubric.rubric_version_id === 'system-default-rubric') || payload.rubrics[0]
}

export function findSystemPrompt(payload: ProfilesPayload) {
  return payload.prompts.find((prompt) => prompt.prompt_version_id === 'system-default-prompt') || payload.prompts[0]
}

export function profileJudges(profile: EvaluationProfile, payload: ProfilesPayload) {
  const ids = new Set((profile.default_custom_judge_ids || []).map((id) => id.replace(/^custom:/, '')))
  const customJudges = (payload.customJudges || [])
    .filter((judge) =>
      judge.evaluation_profile_id === profile.profile_id ||
      ids.has(judge.custom_judge_id)
    )
    .sort((left, right) => (left.display_order ?? 999) - (right.display_order ?? 999))
    .map(customJudgeToDraft)

  if (customJudges.length > 0) return customJudges

  const systemIds = new Set(profile.default_system_judge_ids || [])
  const systemJudges = systemIds.size > 0
    ? payload.systemJudges.filter((judge) => systemIds.has(judge.judge_id))
    : profile.source_type === 'system'
      ? payload.systemJudges
      : []

  return systemJudges.map(officialTemplateToJudge)
}

// These are draft-conversion policies, not permission/authorization modes.
// The diagnostic playground retains system identity and an empty missing rubric.
export function profileToDraft(
  profile: EvaluationProfile,
  payload: ProfilesPayload,
  mode: 'workbench' | 'playground' = 'workbench',
): ProfileDraft {
  const rubric = profile.rubric_version_id
    ? payload.rubrics.find((item) => item.rubric_version_id === profile.rubric_version_id) || findSystemRubric(payload)
    : findSystemRubric(payload)
  const prompt = profile.prompt_version_id
    ? payload.prompts.find((item) => item.prompt_version_id === profile.prompt_version_id) || findSystemPrompt(payload)
    : findSystemPrompt(payload)

  return {
    profile_id: mode === 'workbench' && profile.source_type === 'system' ? null : profile.profile_id,
    source_type: profile.source_type,
    name: profile.name,
    description: profile.description || '',
    purpose: profile.purpose || '',
    rubric_version_id: profile.rubric_version_id || null,
    prompt_version_id: profile.prompt_version_id || null,
    rubricName: rubric?.name || `${profile.name} rubric`,
    rubricDescription: rubric?.description || '',
    metrics: cloneMetrics(rubric?.metrics || (mode === 'workbench' ? [starterMetric()] : [])),
    rejectionReasons: (rubric?.rejection_reasons || []).join('\n'),
    promptName: prompt?.name || `${profile.name} instructions`,
    promptDescription: prompt?.description || '',
    promptTemplate: prompt?.prompt_template || DEFAULT_EVALUATOR_PROMPT_TEMPLATE,
    visualPromptTemplate: prompt?.visual_prompt_template || '',
    guidancePrompt: prompt?.guidance_prompt || '',
    judges: profileJudges(profile, payload),
  }
}

export function newBlankDraft(): ProfileDraft {
  return {
    profile_id: null,
    source_type: 'custom',
    name: 'New evaluation profile',
    description: '',
    purpose: '',
    rubric_version_id: null,
    prompt_version_id: null,
    rubricName: 'New rubric',
    rubricDescription: '',
    metrics: [],
    rejectionReasons: '',
    promptName: 'New instructions',
    promptDescription: '',
    promptTemplate: DEFAULT_EVALUATOR_PROMPT_TEMPLATE,
    visualPromptTemplate: '',
    guidancePrompt: '',
    judges: [],
  }
}

export function copyDraftFromProfile(profile: EvaluationProfile, payload: ProfilesPayload): ProfileDraft {
  const draft = profileToDraft(profile, payload)
  const templateJudges = draft.judges.length > 0
    ? draft.judges.map((judge) => ({ ...judge, custom_judge_id: null }))
    : payload.systemJudges.map(officialTemplateToJudge)

  return {
    ...draft,
    profile_id: null,
    source_type: 'custom',
    name: `${profile.name} copy`,
    rubric_version_id: null,
    prompt_version_id: null,
    rubricName: `${profile.name} rubric copy`,
    promptName: `${profile.name} instructions copy`,
    judges: templateJudges,
  }
}
