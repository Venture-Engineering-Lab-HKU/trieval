import type { UserTeamCohortRow } from '@/lib/workspace/user-team-cohorts-client'

export type TeamDirectoryFilter = 'all' | 'manager' | 'member'

export function teamDirectoryRole(team: UserTeamCohortRow) {
  if (team.can_manage) return 'Manager'
  if (team.access_role === 'evaluator') return 'Evaluator'
  if (team.access_role === 'entrepreneur') return 'Submitter'
  return 'Team member'
}

export function summarizeTeamDirectory(teams: UserTeamCohortRow[]) {
  const manager = teams.filter(team => team.can_manage).length
  return { all: teams.length, manager, member: teams.length - manager }
}

export function filterTeamDirectory(teams: UserTeamCohortRow[], query: string, filter: TeamDirectoryFilter) {
  const normalized = query.trim().toLowerCase()
  return teams.filter(team => {
    const roleMatches = filter === 'all' || (filter === 'manager' ? team.can_manage : !team.can_manage)
    const searchMatches = !normalized || [team.name, team.description, teamDirectoryRole(team)]
      .some(value => value?.toLowerCase().includes(normalized))
    return roleMatches && searchMatches
  })
}
