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
      'update_evaluator_prompt',
      'add_judge',
      'update_judges',
      'validate_profile',
    ],
    pendingApprovals: input.pendingApprovals || [],
  }
}
