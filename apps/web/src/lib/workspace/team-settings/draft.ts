import type { EvaluationMetric, RubricGroup } from '@/lib/types'
import { SYSTEM_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import type {
  EvaluationProfileOption,
  RubricCopySource,
  TeamSettingsCohort,
  TeamWorkflowDraft,
} from './contracts'

export const DEFAULT_PROFILE_OPTION: EvaluationProfileOption = {
  profile_id: SYSTEM_PROFILE_ID,
  name: 'Venture Pitch Review',
  description: 'Default review setup for submitted materials.',
  purpose: 'Evaluate readiness, evidence quality, communication, execution risk, and overall strength.',
  rubric_version_id: null,
  prompt_version_id: null,
  judge_selection: 'random',
  default_system_judge_ids: [],
  default_custom_judge_ids: [],
  source_type: 'system',
}

export const STARTER_METRIC: EvaluationMetric = {
  id: 'new_criterion',
  name: 'New criterion',
  description: 'Describe what a strong submission must prove for this criterion.',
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

export function nextMetric(current: EvaluationMetric[]): EvaluationMetric {
  const nextOrder = current.length + 1
  return {
    ...STARTER_METRIC,
    id: `criterion_${Date.now()}`,
    name: `Criterion ${nextOrder}`,
    weight: 0,
    order: nextOrder,
  }
}

export function teamWorkflowDraft(cohort: TeamSettingsCohort): TeamWorkflowDraft {
  return {
    evaluationModePolicy: cohort.evaluation_mode_policy === 'locked' ? 'locked' : 'entrepreneur_choice',
    lockedEvaluationMode: ['ai', 'human', 'hybrid'].includes(cohort.locked_evaluation_mode ?? '')
      ? cohort.locked_evaluation_mode as TeamWorkflowDraft['lockedEvaluationMode'] : 'ai',
    submissionOpensAt: cohort.submission_opens_at ? cohort.submission_opens_at.slice(0, 16) : '',
    submissionClosesAt: cohort.submission_closes_at ? cohort.submission_closes_at.slice(0, 16) : '',
  }
}

export function loadedTeamRubricGroups(groups: RubricGroup[], requestedId?: string | null) {
  const rubricGroups = groups.map(group => ({ ...group, is_active: group.group_id === (requestedId ?? null) }))
  return {
    rubricGroups,
    activeRubricGroupId: rubricGroups.some(group => group.group_id === requestedId) ? requestedId ?? null : null,
  }
}

export function teamRubricCopySources(cohorts: RubricCopySource[], cohortId: string) {
  return cohorts.filter(item => item.cohort_id && item.cohort_id !== cohortId)
    .map(item => ({ cohort_id: item.cohort_id, name: item.name }))
}
