import type { UserTeamCohortRow } from '@/lib/workspace/user-team-cohorts-client'
import { DataListRow } from '@/components/ui/data-list'
import { teamDirectoryRole } from '@/lib/workspace/teams/team-directory-model'

export function TeamRowCard({ cohort }: { cohort: UserTeamCohortRow }) {
  const role = teamDirectoryRole(cohort)
  return (
    <DataListRow
      href={`/user/teams/${cohort.cohort_id}`}
      title={cohort.name}
      description={cohort.description?.trim() || 'Shared submissions and evaluation work'}
      actionLabel="Open team"
      values={[
        { label: 'Role', value: role, tone: cohort.can_manage ? 'default' : 'muted' },
        { label: 'Members', value: `${cohort.member_count ?? '—'} ${cohort.member_count === 1 ? 'member' : 'members'}`, align: 'end' },
      ]}
    />
  )
}
