import type { EvaluationMetric, RubricGroup } from '@/lib/types'
import type {
  EvaluationProfileOption,
  RubricCopySource,
  RubricGroupInput,
  TeamEvaluationSettings,
  TeamSettingsPatch,
  TeamSettingsResponse,
} from './contracts'
import type { teamWorkflowPayload } from './save-contracts'

type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
type ConfigurationReceivers = {
  settings: (settings: TeamEvaluationSettings) => void
  groups: (groups: RubricGroup[], activeGroupId?: string | null) => void
  copySources: (cohorts: RubricCopySource[]) => void
  profiles: (profiles: EvaluationProfileOption[]) => void
}

export function createTeamSettingsClient(request: Request) {
  async function data(response: Response, fallback: string) {
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload.error || fallback)
    return payload
  }
  async function write(url: string, method: 'PUT' | 'POST', body: unknown, fallback: string) {
    const response = await request(url, {
      method,
      ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    })
    return data(response, fallback)
  }

  return {
    // Four concurrent requests, then ordered incremental hydration, as before.
    // A rejected optional request still fails the whole load; a non-OK optional
    // response instead falls back without parsing its body. Do not use allSettled.
    async loadConfiguration(cohortId: string, receive: ConfigurationReceivers) {
      const [settingsRes, groupsRes, cohortsRes, profilesRes] = await Promise.all([
        request(`/api/cohorts/${cohortId}/settings`),
        request(`/api/cohorts/${cohortId}/rubric-groups`),
        request('/api/cohorts?status=active'),
        request('/api/user/evaluation-profiles'),
      ])
      if (!settingsRes.ok) throw new Error('Failed to load team settings')
      const { settings } = await settingsRes.json() as { settings: TeamEvaluationSettings }
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)
        || (settings.evaluation_metrics != null && !Array.isArray(settings.evaluation_metrics))) {
        throw new Error('Invalid team settings response')
      }
      receive.settings(settings)
      const groups = groupsRes.ok ? (await groupsRes.json()).groups ?? [] : []
      if (!Array.isArray(groups)) throw new Error('Invalid rubric groups response')
      receive.groups(groups, settings.active_rubric_group_id)
      const cohorts = cohortsRes.ok ? (await cohortsRes.json()).cohorts ?? [] : []
      if (!Array.isArray(cohorts)) throw new Error('Invalid team sources response')
      receive.copySources(cohorts)
      const profiles = profilesRes.ok ? (await profilesRes.json()).profiles || [] : []
      if (!Array.isArray(profiles)) throw new Error('Invalid team profiles response')
      receive.profiles(profiles)
    },
    async readSourceSettings(cohortId: string): Promise<TeamSettingsResponse> {
      return data(await request(`/api/cohorts/${cohortId}/settings`), 'Failed to load source team rubric')
    },
    saveWorkflow: (cohortId: string, body: ReturnType<typeof teamWorkflowPayload>) =>
      write(`/api/cohorts/${cohortId}`, 'PUT', body, 'Failed to save submission rules'),
    saveName: (cohortId: string, name: string) =>
      write(`/api/cohorts/${cohortId}`, 'PUT', { name }, 'Failed to rename the team'),
    saveSettings: (cohortId: string, body: TeamSettingsPatch, fallback: string) =>
      write(`/api/cohorts/${cohortId}/settings`, 'PUT', body, fallback),
    async createRubricGroup(cohortId: string, body: RubricGroupInput, fallback: string, activate = false): Promise<RubricGroup> {
      return (await write(`/api/cohorts/${cohortId}/rubric-groups`, 'POST', { ...body, ...(activate ? { activate: true } : {}) }, fallback)).group
    },
    async updateRubricGroup(groupId: string, metrics: EvaluationMetric[], activate = false): Promise<RubricGroup> {
      return (await write(`/api/rubric-groups/${groupId}`, 'PUT', { metrics, ...(activate ? { activate: true } : {}) }, 'Failed to update team rubric')).group
    },
    async activateRubricGroup(cohortId: string, groupId: string): Promise<RubricGroup> {
      return (await write(`/api/cohorts/${cohortId}/rubric-groups/${groupId}/activate`, 'POST', undefined, 'Failed to switch rubric')).group
    },
  }
}

export type TeamSettingsClient = ReturnType<typeof createTeamSettingsClient>
