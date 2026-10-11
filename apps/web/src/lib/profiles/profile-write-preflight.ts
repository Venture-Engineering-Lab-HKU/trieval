import type { SupabaseClient } from '@supabase/supabase-js'
import type { EvaluationMetric } from '@/lib/types'
import { validateMetrics, validatePromptTemplate, validateVisualPromptTemplate } from './settings-manager'

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/** Validate the complete request before modifying any reusable configuration. */
export function profileWriteError(body: Record<string, unknown>): string | null {
  if (body.rubric != null) {
    if (!object(body.rubric) || !Array.isArray(body.rubric.metrics)) return 'Rubric metrics are required'
    const validation = validateMetrics(body.rubric.metrics as EvaluationMetric[])
    if (!validation.valid) return validation.errors.join(', ')
  }
  if (body.prompt != null) {
    if (!object(body.prompt) || typeof body.prompt.prompt_template !== 'string') return 'Evaluator prompt is required'
    const validation = validatePromptTemplate(body.prompt.prompt_template)
    if (!validation.valid) return validation.errors.join(', ')
    if (body.prompt.visual_prompt_template) {
      if (typeof body.prompt.visual_prompt_template !== 'string') return 'Visual prompt must be text'
      const visual = validateVisualPromptTemplate(body.prompt.visual_prompt_template)
      if (!visual.valid) return visual.errors.join(', ')
    }
  }
  if (body.judge_group != null) {
    if (!Array.isArray(body.judge_group) || (body.judge_group.length > 0 && body.judge_group.length < 3)) return 'A profile judge group must have at least 3 judges'
    for (const [index, judge] of body.judge_group.entries()) {
      if (!object(judge) || typeof judge.name !== 'string' || !judge.name.trim()) return `Judge ${index + 1} needs a name`
      if (judge.authoring_mode === 'prompt' && (typeof judge.prompt_override !== 'string' || !judge.prompt_override.trim())) return `Judge ${index + 1} advanced instructions are empty`
    }
  }
  return null
}

export async function assertOwnedProfileReferences(db: SupabaseClient, ownerUserId: string, refs: { profileId: string | null; rubricId: string | null; promptId: string | null }) {
  for (const [table, field, id] of [
    ['evaluation_profiles', 'profile_id', refs.profileId],
    ['evaluation_rubric_versions', 'rubric_version_id', refs.rubricId],
    ['evaluation_prompt_versions', 'prompt_version_id', refs.promptId],
  ] as const) {
    if (!id) continue
    const { data, error } = await db.from(table).select(field).eq(field, id).eq('owner_user_id', ownerUserId).maybeSingle()
    if (error) throw new Error('Profile configuration unavailable; no changes were made')
    if (!data) return false
  }
  return true
}
