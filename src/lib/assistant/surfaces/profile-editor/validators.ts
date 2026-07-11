import type { ProfilePatch } from '@/lib/assistant/runtime/state'
import type { ProfileEditorState, ProfileEditorValidation } from '@/lib/assistant/surfaces/profile-editor/state'
import type { EvaluationMetric } from '@/lib/types'

export function validateMetrics(metrics: EvaluationMetric[] = []) {
  const errors: string[] = []
  const total = metrics.reduce((sum, metric) => sum + (Number(metric.weight) || 0), 0)
  if (!metrics.length) errors.push('Rubric must include at least one metric.')
  if (metrics.some((metric) => !metric.name?.trim())) errors.push('Every metric needs a name.')
  if (metrics.length && Math.abs(total - 100) > 0.01) errors.push(`Rubric weights must add to 100%, currently ${total}%.`)
  return errors
}

export function validateProfile(profile: ProfileEditorState | null): ProfileEditorValidation {
  const errors: string[] = []
  const warnings: string[] = []

  if (!profile) {
    return {
      valid: false,
      errors: ['No profile is visible to Scout.'],
      warnings,
    }
  }

  if (!profile.name?.trim()) errors.push('Profile name is missing.')
  errors.push(...validateMetrics(profile.metrics))
  if (!profile.promptTemplate?.includes('{{criteria_list}}')) {
    errors.push('Evaluator prompt must include {{criteria_list}}.')
  }
  if ((profile.judges || []).length > 0 && profile.judges.length < 3) {
    warnings.push('Judge group has fewer than 3 judges.')
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

export function validatePatch(patch: ProfilePatch) {
  const errors: string[] = []
  if (patch.metrics) errors.push(...validateMetrics(patch.metrics))
  if (typeof patch.promptTemplate === 'string' && !patch.promptTemplate.includes('{{criteria_list}}')) {
    errors.push('Evaluator prompt must include {{criteria_list}}.')
  }
  if (patch.judges && patch.judges.some((judge) => !judge.name?.trim())) {
    errors.push('Every judge needs a name.')
  }
  return errors
}
