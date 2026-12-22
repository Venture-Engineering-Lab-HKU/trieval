import type { SurfaceContext } from '@/lib/assistant/runtime/state'
import type { ProfileEditorState } from '@/lib/assistant/surfaces/profile-editor/state'

export function profileFromSurface(context: SurfaceContext): ProfileEditorState | null {
  const value = context.visibleState
  if (!value || typeof value !== 'object') return null
  const candidate = value as ProfileEditorState
  return {
    ...candidate,
    metrics: Array.isArray(candidate.metrics) ? candidate.metrics : [],
    judges: Array.isArray(candidate.judges) ? candidate.judges : [],
  }
}

export function toProfileSurfaceContext(input: {
  mode: 'create_profile' | 'edit_profile'
  profile: ProfileEditorState
  allowedTools?: SurfaceContext['allowedTools']
  pendingApprovals?: SurfaceContext['pendingApprovals']
}): SurfaceContext {
  return {
    surface: 'profile-editor',
    mode: input.mode,
    entityId: input.profile.profile_id || null,
    entityName: input.profile.name || null,
    visibleState: input.profile as unknown as Record<string, unknown>,
    allowedTools: input.allowedTools || [
      'read_profile',
      'update_profile_details',
      'add_rubric_metric',
      'update_rubric',
      'add_judge',
      'update_judges',
      'validate_profile',
    ],
    pendingApprovals: input.pendingApprovals || [],
  }
}

// What Scout is shown of the open template: the fields the editor shows, in the
// editor's order. Internal fields (prompt text, score anchors, ids) stay out so
// Scout never comments on things the person cannot see or change.
export function templateDigest(profile: ProfileEditorState | null) {
  if (!profile) return 'No template is open.'
  return {
    name: profile.name,
    what_it_judges: profile.purpose || profile.description || '',
    scoring_part_count: profile.metrics.length,
    scoring_parts: profile.metrics.map((metric) => ({
      name: metric.name,
      what_it_checks: metric.description,
      weight: metric.weight,
      signals: metric.subcriteria?.map((item) => item.name) || [],
    })),
    judge_count: profile.judges.length,
    judges: profile.judges.map((judge) => ({
      name: judge.name,
      lens: judge.role_label || judge.title,
      background: judge.expertise,
      how_they_judge: judge.investment_strategy,
      strictness: judge.strictness,
      risk_tolerance: judge.risk_tolerance,
      extra_instructions: judge.prompt_override || '',
    })),
  }
}
