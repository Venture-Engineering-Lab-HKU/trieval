import { formatVersionName } from '@/lib/versions/version-format'
import type { AdminSubmissionRow, DeckWithTeamAndScore } from './directory-contracts'

export function displayScore10(value: number) {
  return value > 10 ? value / 10 : value
}

export function scoreLabel(deck: DeckWithTeamAndScore) {
  if (typeof deck.average_score !== 'number') return '—'
  return displayScore10(deck.average_score).toFixed(1)
}

function branchSortValue(deck: Pick<DeckWithTeamAndScore, 'branch_order' | 'created_at'>) {
  return `${String(deck.branch_order || 1).padStart(5, '0')}:${deck.created_at}`
}

function submissionKey(deck: DeckWithTeamAndScore) {
  return deck.team_id || deck.branch_created_from_deck_id || deck.deck_id
}

export function toSubmissionRows(decks: DeckWithTeamAndScore[]): AdminSubmissionRow[] {
  const groups = new Map<string, DeckWithTeamAndScore[]>()

  for (const deck of decks) {
    const key = submissionKey(deck)
    groups.set(key, [...(groups.get(key) || []), deck])
  }

  return Array.from(groups.entries()).map(([key, group]) => {
    const branches = [...group].sort((left, right) => branchSortValue(left).localeCompare(branchSortValue(right)))
    const latest = branches[branches.length - 1]

    return {
      submission_id: key,
      title: latest.teams?.team_name?.trim() || latest.branch_name?.trim() || 'Untitled submission',
      track: latest.cohorts?.name?.trim() || 'Independent',
      latest_status: latest.status,
      latest_score: typeof latest.average_score === 'number' ? latest.average_score : null,
      updated_at: latest.created_at,
      latest_deck_id: latest.deck_id,
      branches: branches.map((branch) => ({
        branch_id: branch.deck_id,
        branch_name: formatVersionName(branch.branch_name, branch.branch_order),
        branch_order: branch.branch_order || 1,
        status: branch.status,
        latest_score: typeof branch.average_score === 'number' ? branch.average_score : null,
        created_at: branch.created_at,
      })),
    }
  }).sort((left, right) => new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime())
}
