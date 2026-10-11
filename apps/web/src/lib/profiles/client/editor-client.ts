import type { EvaluationProfile, ProfilesPayload } from '../editor-contracts'
import type { ProfileSavePayload } from '../editor-save'

type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

// Keep the current API and auth/cache adapter. No SDK, database or provider here.
export function createProfileEditorClient(request: Request) {
  async function post(body: ProfileSavePayload | { action: 'delete'; profile_id: string }, fallback: string) {
    const response = await request('/api/user/evaluation-profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || fallback)
    if ('action' in body) {
      if (data?.ok !== true) throw new Error('Delete was not acknowledged')
    } else if (!data?.profile || typeof data.profile.profile_id !== 'string' || !data.profile.profile_id) {
      throw new Error('Save was not acknowledged. Reload profiles before retrying to check whether the write completed.')
    }
    return data as { profile?: EvaluationProfile }
  }

  return {
    async loadProfiles(): Promise<ProfilesPayload> {
      const response = await request('/api/user/evaluation-profiles')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not load profiles')
      if (!data || !['profiles', 'rubrics', 'prompts', 'systemJudges', 'customJudges'].every(key => Array.isArray(data[key]))) throw new Error('Invalid profile source')
      return data as ProfilesPayload
    },
    saveProfile: (payload: ProfileSavePayload) => post(payload, 'Could not save profile'),
    deleteProfile: (profileId: string) => post({ action: 'delete', profile_id: profileId }, 'Could not delete profile'),
  }
}
