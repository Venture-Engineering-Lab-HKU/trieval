'use client'

import { authFetch } from '@/lib/api-client'

export type TeamAdminCohortRow = {
  cohort_id: string
  name: string
  description?: string | null
  member_count?: number
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
}

export async function fetchTeamAdminCohorts(): Promise<TeamAdminCohortRow[]> {
  const response = await authFetch('/api/cohorts?status=active')
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new Error(payload.error || 'Failed to load teams')
  }
  const payload = await response.json()
  return payload.cohorts ?? []
}
