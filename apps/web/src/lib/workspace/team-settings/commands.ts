import type { EvaluationMetric, RubricGroup } from '@/lib/types'
import type { TeamSettingsCohort } from './contracts'
import type { TeamSettingsClient } from './client'
import { STARTER_METRIC } from './draft'

// The create/update endpoint saves and activates in one database transaction.
// Copy still reads its source first, but has only one target write.
export async function createTeamRubric(
  client: TeamSettingsClient,
  cohortId: string,
  name: string,
  metrics: EvaluationMetric[],
) {
  const group = await client.createRubricGroup(cohortId, {
    name,
    description: 'Team-owned scoring rubric',
    metrics: metrics.length > 0 ? metrics : [{ ...STARTER_METRIC }],
    rejection_reasons: [],
  }, 'Failed to create rubric', true)
  return group
}

export async function saveTeamRubric(
  client: TeamSettingsClient,
  cohort: TeamSettingsCohort,
  metrics: EvaluationMetric[],
  rubricGroups: RubricGroup[],
  activeRubricGroupId: string | null,
  now = () => new Date().toISOString(),
) {
  const activeGroup = rubricGroups.find(group => group.group_id === activeRubricGroupId)
  let nextActiveGroupId = activeGroup?.cohort_id === cohort.cohort_id ? activeGroup.group_id : null
  let nextGroups = rubricGroups
  if (nextActiveGroupId) {
    const group = await client.updateRubricGroup(nextActiveGroupId, metrics, true)
    nextGroups = rubricGroups.map(item =>
      item.group_id === group.group_id ? { ...group, is_active: true } : { ...item, is_active: false }
    )
  } else {
    const group = await client.createRubricGroup(cohort.cohort_id, {
      name: `${cohort.name} rubric ${now()}`,
      description: 'Team-owned scoring rubric',
      metrics,
      rejection_reasons: [],
    }, 'Failed to create team rubric', true)
    nextActiveGroupId = group.group_id
    nextGroups = [...rubricGroups.map(item => ({ ...item, is_active: false })), { ...group, is_active: true }]
  }
  return { rubricGroups: nextGroups, activeRubricGroupId: nextActiveGroupId }
}

export async function copyTeamRubric(
  client: TeamSettingsClient,
  cohortId: string,
  sourceCohortId: string,
  sourceTeamName?: string,
  now = () => new Date().toISOString(),
) {
  const source = await client.readSourceSettings(sourceCohortId)
  const copiedMetrics = source.settings?.evaluation_metrics
  if (!Array.isArray(copiedMetrics) || copiedMetrics.length === 0) {
    throw new Error('Source team does not have a rubric to copy')
  }
  const sourceGroups = Array.isArray(source.rubricGroups) ? source.rubricGroups : []
  const sourceGroup = sourceGroups.find(group => group.group_id === source.settings?.active_rubric_group_id)
  const group = await client.createRubricGroup(cohortId, {
    name: `${sourceTeamName || 'Team'} rubric copy ${now()}`,
    description: `Copied from ${sourceTeamName || 'another team'}`,
    metrics: copiedMetrics,
    rejection_reasons: sourceGroup?.rejection_reasons || [],
  }, 'Failed to copy team rubric', true)
  return { group, metrics: copiedMetrics }
}
