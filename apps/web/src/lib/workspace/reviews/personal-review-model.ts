export type PersonalReviewFilter = 'todo' | 'submitted'

type PersonalReviewAssignment = {
  status: string
  panel_name?: string | null
  decks?: {
    version?: string | null
    status?: string | null
    file_url?: string | null
    requested_evaluation_mode?: string | null
    teams?: { team_name?: string | null } | Array<{ team_name?: string | null }>
  } | Array<{
    version?: string | null
    status?: string | null
    file_url?: string | null
    requested_evaluation_mode?: string | null
    teams?: { team_name?: string | null } | Array<{ team_name?: string | null }>
  }>
}

export function personalReviewDeck<T extends PersonalReviewAssignment>(row: T) {
  return Array.isArray(row.decks) ? row.decks[0] : row.decks
}

export function personalReviewTeamName(row: PersonalReviewAssignment) {
  const deck = personalReviewDeck(row)
  const teams = deck?.teams
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown team'
  return teams?.team_name || 'Unknown team'
}

export function summarizePersonalReviews(rows: PersonalReviewAssignment[]) {
  const submitted = rows.filter(row => row.status === 'completed').length
  return { todo: rows.length - submitted, submitted }
}

export function filterPersonalReviews<T extends PersonalReviewAssignment>(rows: T[], query: string, filter: PersonalReviewFilter) {
  const normalized = query.trim().toLowerCase()
  return rows.filter(row => {
    const submitted = row.status === 'completed'
    const filterMatches = filter === 'submitted' ? submitted : !submitted
    const deck = personalReviewDeck(row)
    const queryMatches = !normalized || [personalReviewTeamName(row), row.panel_name, row.status, deck?.version, deck?.status]
      .some(value => value?.toLowerCase().includes(normalized))
    return filterMatches && queryMatches
  })
}
