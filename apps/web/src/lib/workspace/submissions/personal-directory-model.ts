import type { AccessibleDeckRow, PersonalSubmissionRow } from './personal-directory-contracts'

export type OwnSubmissionStatusFilter = 'all' | 'evaluating' | 'completed' | 'failed'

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

export function ownSubmissionStatusFilter(status: string): OwnSubmissionStatusFilter {
  if (status === 'assigned' || status === 'evaluating') return 'evaluating'
  if (status === 'completed') return 'completed'
  if (status === 'failed') return 'failed'
  return 'all'
}

export function summarizeOwnSubmissionFilters(rows: PersonalSubmissionRow[]) {
  return {
    all: rows.length,
    evaluating: rows.filter(row => ownSubmissionStatusFilter(row.latest_status) === 'evaluating').length,
    completed: rows.filter(row => ownSubmissionStatusFilter(row.latest_status) === 'completed').length,
    failed: rows.filter(row => ownSubmissionStatusFilter(row.latest_status) === 'failed').length,
  }
}

export function filterOwnSubmissions(rows: PersonalSubmissionRow[], query: string, statusFilter: OwnSubmissionStatusFilter) {
  const normalized = query.trim().toLowerCase()
  return rows.filter(row => {
    const statusMatches = statusFilter === 'all' || ownSubmissionStatusFilter(row.latest_status) === statusFilter
    const queryMatches = !normalized || [row.title, row.track, row.team_context?.name, ...row.branches.map(branch => branch.branch_name)]
      .some(value => value?.toLowerCase().includes(normalized))
    return statusMatches && queryMatches
  })
}

export function paginateOwnSubmissions(rows: PersonalSubmissionRow[], page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(Math.max(0, page), totalPages - 1)
  const firstItem = rows.length ? currentPage * pageSize + 1 : 0
  const lastItem = Math.min((currentPage + 1) * pageSize, rows.length)
  return {
    rows: rows.slice(currentPage * pageSize, currentPage * pageSize + pageSize),
    currentPage,
    totalPages,
    firstItem,
    lastItem,
    totalItems: rows.length,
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
