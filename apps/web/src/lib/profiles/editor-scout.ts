import type { ProfilePatch, ToolName } from '@/lib/assistant/runtime/state'
import type { ProfileEditorState } from '@/lib/assistant/surfaces/profile-editor/state'
import type { ProfileDraft, EditorTab, EvaluationProfile, ProfilesPayload } from './editor-contracts'
import { cloneMetrics, profileToDraft } from './editor-draft'

export const READ_ONLY_SCOUT_TOOLS: ToolName[] = ['read_profile', 'validate_profile']

export function profileToPlaygroundState(profile: EvaluationProfile, payload: ProfilesPayload): ProfileEditorState {
  return profileToDraft(profile, payload, 'playground')
}

export function draftToAssistantState(draft: ProfileDraft): ProfileEditorState {
  return {
    profile_id: draft.profile_id,
    source_type: draft.source_type,
    name: draft.name,
    description: draft.description,
    purpose: draft.purpose,
    rubric_version_id: draft.rubric_version_id,
    prompt_version_id: draft.prompt_version_id,
    rubricName: draft.rubricName,
    rubricDescription: draft.rubricDescription,
    metrics: cloneMetrics(draft.metrics),
    rejectionReasons: draft.rejectionReasons,
    promptName: draft.promptName,
    promptDescription: draft.promptDescription,
    promptTemplate: draft.promptTemplate,
    visualPromptTemplate: draft.visualPromptTemplate,
    guidancePrompt: draft.guidancePrompt,
    judges: draft.judges.map((judge) => ({ ...judge })),
  }
}

// Called only for an applied patch returned by the existing approval flow.
// This updates a draft only; it deliberately has no persistence dependency.
export function applyApprovedScoutPatch(current: ProfileDraft, patch: ProfilePatch): ProfileDraft
export function applyApprovedScoutPatch(current: ProfileEditorState, patch: ProfilePatch): ProfileEditorState
export function applyApprovedScoutPatch(current: ProfileEditorState, patch: ProfilePatch): ProfileEditorState {
  return {
    ...current,
    ...(typeof patch.name === 'string' ? { name: patch.name } : {}),
    ...(typeof patch.description === 'string' ? { description: patch.description } : {}),
    ...(typeof patch.purpose === 'string' ? { purpose: patch.purpose } : {}),
    ...(typeof patch.rubricName === 'string' ? { rubricName: patch.rubricName } : {}),
    ...(typeof patch.rubricDescription === 'string' ? { rubricDescription: patch.rubricDescription } : {}),
    ...(Array.isArray(patch.metrics) ? { metrics: cloneMetrics(patch.metrics) } : {}),
    ...(typeof patch.rejectionReasons === 'string' ? { rejectionReasons: patch.rejectionReasons } : {}),
    ...(typeof patch.promptName === 'string' ? { promptName: patch.promptName } : {}),
    ...(typeof patch.promptDescription === 'string' ? { promptDescription: patch.promptDescription } : {}),
    ...(typeof patch.promptTemplate === 'string' ? { promptTemplate: patch.promptTemplate } : {}),
    ...(typeof patch.visualPromptTemplate === 'string' ? { visualPromptTemplate: patch.visualPromptTemplate } : {}),
    ...(typeof patch.guidancePrompt === 'string' ? { guidancePrompt: patch.guidancePrompt } : {}),
    ...(Array.isArray(patch.judges) ? { judges: patch.judges.map((judge) => ({ ...judge })) } : {}),
  }
}

export function scoutPatchEditorTab(sourceTool?: ToolName | null): EditorTab | null {
  if (sourceTool === 'update_rubric' || sourceTool === 'add_rubric_metric') return 'rubric'
  if (sourceTool === 'update_evaluator_prompt') return 'instructions'
  if (sourceTool === 'update_judges' || sourceTool === 'add_judge') return 'judges'
  if (sourceTool === 'update_profile_details') return 'details'
  return null
}
