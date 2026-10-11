import type { ProfileDraft } from './editor-contracts'
import { lines, orderedMetrics, slug, weightTotal } from './editor-draft'
import { missingEvaluatorPromptPlaceholders } from '@/lib/evaluation/prompt-template'

// Preserve the existing client save gates and their first-error ordering.
// Scout validation and server validation have different contracts.
export function profileSaveError(draft: ProfileDraft): string | null {
  if (!draft.name.trim()) return 'Profile name is required'
  if (!draft.metrics.length) return 'Add at least one rubric metric'
  if (draft.metrics.some(metric => !Number.isFinite(metric.weight)) || Math.abs(weightTotal(draft.metrics) - 100) > 0.01) return 'Rubric weights must add up to 100%'
  const ids = draft.metrics.map((metric, index) => slug(metric.name || metric.id, `criterion_${index + 1}`))
  if (new Set(ids).size !== ids.length) return 'Rubric metric names must produce unique IDs'
  const missing = missingEvaluatorPromptPlaceholders(draft.promptTemplate)
  if (!draft.promptTemplate.trim() || missing.length > 0) {
    return `Evaluator prompt is missing: ${missing.map((placeholder) => `{{${placeholder}}}`).join(', ')}`
  }
  if (draft.judges.length < 3) return 'Create at least 3 judges for this profile'
  const missingName = draft.judges.findIndex((judge) => !judge.name.trim())
  if (missingName >= 0) return `Judge ${missingName + 1} needs a name`
  return null
}

export function profileSavePayload(draft: ProfileDraft) {
  const normalizedMetrics = orderedMetrics(draft.metrics).map((metric, index) => ({
    ...metric,
    id: slug(metric.name || metric.id, `criterion_${index + 1}`),
    name: metric.name.trim() || `Metric ${index + 1}`,
    description: metric.description.trim() || 'No description provided.',
    weight: Number(metric.weight) || 0,
    order: index + 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
  }))

  return {
    profile_id: draft.profile_id,
    name: draft.name,
    description: draft.description,
    purpose: draft.purpose,
    rubric_version_id: draft.rubric_version_id,
    prompt_version_id: draft.prompt_version_id,
    judge_selection: 'manual',
    rubric: {
      id: draft.rubric_version_id,
      name: draft.rubricName || `${draft.name} rubric`,
      description: draft.rubricDescription,
      metrics: normalizedMetrics,
      rejection_reasons: lines(draft.rejectionReasons),
    },
    prompt: {
      id: draft.prompt_version_id,
      name: draft.promptName || `${draft.name} instructions`,
      description: draft.promptDescription,
      prompt_template: draft.promptTemplate,
      visual_prompt_template: draft.visualPromptTemplate,
      guidance_prompt: draft.guidancePrompt,
    },
    judge_group: draft.judges.map((judge) => ({
      ...judge,
      years_in_vc: judge.years_in_vc ? Number(judge.years_in_vc) : null,
      strictness: Number(judge.strictness || 3),
      risk_tolerance: Number(judge.risk_tolerance || 3),
      experience_level: Number(judge.experience_level || 3),
    })),
  }
}

export type ProfileSavePayload = ReturnType<typeof profileSavePayload>
