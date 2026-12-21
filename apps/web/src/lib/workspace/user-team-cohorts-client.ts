'use client'

import { authFetch } from '@/lib/api-client'

export type UserTeamCohortRow = {
  cohort_id: string
  name: string
  description?: string | null
  member_count?: number
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
  status?: string | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
  access_role?: 'super_admin' | 'team_admin' | 'entrepreneur' | 'evaluator' | 'member'
  can_manage?: boolean
}

export async function fetchUserTeamCohorts(): Promise<UserTeamCohortRow[]> {
  const response = await authFetch('/api/cohorts?status=active&scope=accessible')
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new Error(payload.error || 'Failed to load teams')
  }
  const payload = await response.json()
  return payload.cohorts ?? []
}
