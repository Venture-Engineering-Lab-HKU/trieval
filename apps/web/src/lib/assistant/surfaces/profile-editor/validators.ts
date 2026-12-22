import type { ProfilePatch } from '@/lib/assistant/runtime/state'
import type { ProfileEditorState, ProfileEditorValidation } from '@/lib/assistant/surfaces/profile-editor/state'
import { judgeStyleGaps } from '@/lib/assistant/surfaces/profile-editor/judge-style'
import type { EvaluationMetric } from '@/lib/types'
import { missingEvaluatorPromptPlaceholders } from '@/lib/evaluation/prompt-template'

export function validateMetrics(metrics: EvaluationMetric[] = []) {
  const errors: string[] = []
  const total = metrics.reduce((sum, metric) => sum + (Number(metric.weight) || 0), 0)
  if (!metrics.length) errors.push('Add at least one scoring part.')
  if (metrics.some((metric) => !metric.name?.trim())) errors.push('Every scoring part needs a name.')
  if (metrics.length && Math.abs(total - 100) > 0.01) errors.push(`Weights must add up to 100%, currently ${total}%.`)
  return errors
}

// What Scout tells the person when asked whether the template is ready. It
// names only what the editor lets them change: the name, scoring parts, judges.
export function validateProfile(profile: ProfileEditorState | null): ProfileEditorValidation {
  const errors: string[] = []
  const warnings: string[] = []

  if (!profile) {
    return {
      valid: false,
      errors: ['No template is open.'],
      warnings,
    }
  }

  if (!profile.name?.trim()) errors.push('The template needs a name.')
  errors.push(...validateMetrics(profile.metrics))
  const judges = profile.judges || []
  if (judges.length < 3) errors.push(`A template needs at least 3 judges, currently ${judges.length}.`)
  if (judges.some((judge) => !judge.name?.trim())) errors.push('Every judge needs a name.')
  if (profile.metrics.length > 6) warnings.push('More than 6 scoring parts makes scores harder to read.')
  const incomplete = judges.filter((judge) => judgeStyleGaps(judge).length > 0)
  if (incomplete.length) {
    warnings.push(`${incomplete.map((judge) => judge.name).join(', ')} ${incomplete.length === 1 ? 'is' : 'are'} missing ${Array.from(new Set(incomplete.flatMap(judgeStyleGaps))).join(', ')}.`)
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
  if (typeof patch.promptTemplate === 'string') {
    const missing = missingEvaluatorPromptPlaceholders(patch.promptTemplate)
    if (missing.length) {
      errors.push(`Evaluator prompt is incomplete. Include these runtime placeholders: ${missing.map((placeholder) => `{{${placeholder}}}`).join(', ')}.`)
    }
  }
  if (patch.judges && patch.judges.some((judge) => !judge.name?.trim())) {
    errors.push('Every judge needs a name.')
  }
  return errors
}
