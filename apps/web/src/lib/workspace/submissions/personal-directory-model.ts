import type { AccessibleDeckRow, PersonalSubmissionRow } from './personal-directory-contracts'

export function modeLabel(mode?: string | null) {
  if (mode === 'human') return 'Human'
  if (mode === 'hybrid') return 'AI + Human'
  return 'AI'
}

export function getTeamName(deck: AccessibleDeckRow) {
  return deck.cohort_name || 'Unknown team'
}

export function getSubmissionName(deck: AccessibleDeckRow) {
  return deck.team_name || deck.teams?.team_name || deck.branch_name || deck.version || 'Untitled submission'
}

export function summarizeOwnSubmissions(rows: PersonalSubmissionRow[]) {
  const versionCount = rows.reduce((sum, row) => sum + row.branches.length, 0)
  const readyReports = rows.filter((row) => row.latest_score !== null).length
  return {
    submissions: rows.length,
    versions: versionCount,
    readyReports,
  }
}

export function filterAccessibleDecks(decks: AccessibleDeckRow[], query: string, statusFilter: string) {
  const q = query.trim().toLowerCase()
  return decks.filter((d) => {
    const matchStatus = statusFilter === 'all' || d.status === statusFilter
    const matchQuery =
      !q ||
      d.teams?.team_name?.toLowerCase().includes(q) ||
      d.cohort_name?.toLowerCase().includes(q) ||
      d.team_name?.toLowerCase().includes(q) ||
      d.version?.toLowerCase().includes(q) ||
      d.branch_name?.toLowerCase().includes(q) ||
      d.deck_id.toLowerCase().includes(q)
    return matchStatus && matchQuery
  })
}

export function summarizeAccessibleDecks(decks: AccessibleDeckRow[]) {
  const completed = decks.filter((d) => d.status === 'completed').length
  const inReview = decks.filter((d) => ['assigned', 'evaluating'].includes(d.status)).length
  return { total: decks.length, completed, inReview }
}

export function statusTone(status: string) {
  switch (status) {
    case 'completed': return 'border-transparent bg-success-surface text-success'
    case 'evaluating':
    case 'assigned': return 'border-transparent bg-warning text-warning-foreground'
    case 'failed': return 'border-transparent bg-danger-surface text-foreground'
    default: return 'border-border bg-card text-muted-foreground'
  }
}
