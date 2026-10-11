import { formatVersionName } from '@/lib/versions/version-format'
import type { DeckRow } from './admin-contracts'

export function teamName(teams: DeckRow['teams']): string {
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown Team'
  return teams?.team_name || 'Unknown Team'
}

export function formatReviewMode(mode?: DeckRow['requested_evaluation_mode'] | null) {
  if (mode === 'human') return 'Human'
  if (mode === 'hybrid') return 'AI + Human'
  return 'AI'
}

export function getVersionLabel(deck: Pick<DeckRow, 'branch_name' | 'branch_order'>) {
  return formatVersionName(deck.branch_name, deck.branch_order)
}
