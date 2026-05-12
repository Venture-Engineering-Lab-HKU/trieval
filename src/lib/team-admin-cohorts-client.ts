'use client'

import { supabase } from '@/lib/supabase'

export type TeamAdminCohortRow = {
  cohort_id: string
  name: string
  description?: string | null
  member_count?: number
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
}

export async function fetchTeamAdminCohorts(): Promise<TeamAdminCohortRow[]> {
  const { data: cohorts, error } = await supabase
    .from('cohorts')
    .select('cohort_id, name, description, evaluation_mode_policy, locked_evaluation_mode, created_at')
    .eq('status', 'active')
    .order('created_at', { ascending: false })

  if (error) throw error

  const rows = cohorts ?? []
  const cohortIds = rows.map((cohort) => cohort.cohort_id).filter(Boolean)
  const memberCounts = new Map<string, number>()

  if (cohortIds.length > 0) {
    const { data: members } = await supabase
      .from('cohort_members')
      .select('cohort_id')
      .in('cohort_id', cohortIds)

    for (const member of members ?? []) {
      memberCounts.set(member.cohort_id, (memberCounts.get(member.cohort_id) ?? 0) + 1)
    }
  }

  return rows.map((cohort) => ({
    ...cohort,
    member_count: memberCounts.get(cohort.cohort_id) ?? 0,
  }))
}
