import type { DeckRow } from './contracts'

export function formatScore(value: number | null | undefined, digits = 1) {
  return value === null || value === undefined || Number.isNaN(Number(value)) ? '-' : Number(value).toFixed(digits)
}

export function formatPercent(value: number | null | undefined) {
  return value === null || value === undefined || Number.isNaN(Number(value)) ? '-' : `${Math.round(Number(value))}%`
}

export function formatDate(value?: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

export function roleLabel(role: string) {
  if (role === 'entrepreneur') return 'Submitter'
  if (role === 'evaluator') return 'Judge'
  if (role === 'team_admin') return 'Manager'
  return role
}

export function deckTeamName(deck: DeckRow) {
  const team = Array.isArray(deck.teams) ? deck.teams[0] : deck.teams
  return deck.team_name || team?.team_name || 'Untitled submission'
}

export function deckMaterialLabel(deck: DeckRow) {
  if (deck.content_type === 'video') return deck.source_type === 'external_url' ? 'Video URL' : 'Video'
  if (deck.content_type === 'image') return 'Image'
  return 'PDF'
}

export function reviewModeLabel(mode?: DeckRow['requested_evaluation_mode']) {
  if (mode === 'human') return 'Human'
  if (mode === 'hybrid') return 'AI + Human'
  return 'AI'
}

export function submissionStatusLabel(status: string) {
  if (status === 'uploaded') return 'Uploaded'
  if (status === 'assigned') return 'Assigned'
  if (status === 'evaluating') return 'Evaluating'
  if (status === 'completed') return 'Report ready'
  if (status === 'failed') return 'Failed'
  return status
}

export function submissionStatusTone(status: string): 'neutral' | 'good' | 'warn' | 'bad' {
  if (status === 'completed') return 'good'
  if (status === 'failed') return 'bad'
  if (status === 'assigned' || status === 'evaluating') return 'warn'
  return 'neutral'
}

export function pitchVideoStatus(deck: DeckRow): 'submitted' | 'missing' {
  if (deck.pitch_video_status) return deck.pitch_video_status
  return deck.content_type === 'video' && deck.source_type === 'external_url' ? 'submitted' : 'missing'
}
