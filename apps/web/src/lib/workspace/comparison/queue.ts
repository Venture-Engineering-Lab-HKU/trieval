import { getQueueDuplicateKey, normalizeSubmissionFiles, type SubmissionQueueItem } from '@/lib/workspace/comparison-group-submissions'

export const INTERNAL_VERSION = 'before' as const

export function hasResolvedTeamName(item: SubmissionQueueItem, defaultTeamName: string) {
  return Boolean(item.teamName.trim() || defaultTeamName.trim())
}

export function hasTeamName(item: SubmissionQueueItem) { return hasResolvedTeamName(item, '') }

export function isQueueItemPending(item: SubmissionQueueItem) {
  return item.status === 'pending' || item.status === 'failed'
}

// Filter against the existing queue only: same-batch duplicates historically
// remain eligible. Changing that policy requires a separate behavioral fix.
export function uniqueQueueAdditions(queue: SubmissionQueueItem[], incoming: SubmissionQueueItem[]) {
  const existing = new Set(queue.map(getQueueDuplicateKey))
  return incoming.filter(item => !existing.has(getQueueDuplicateKey(item)))
}

export function comparisonPdfItems(files: FileList | null, surface: 'create' | 'add', defaultTeamName = '') {
  return normalizeSubmissionFiles(files).filter(item => item.contentType === 'pdf').map(item => ({
    ...item, version: INTERNAL_VERSION,
    teamName: item.teamName || (surface === 'create' ? item.originalFilename?.replace(/\.pdf$/i, '') || '' : defaultTeamName.trim()),
  }))
}

export function comparisonQueueSummary(queue: SubmissionQueueItem[], defaultTeamName = '') {
  return { total: queue.length,
    readyCount: queue.filter(item => item.status !== 'failed' && hasResolvedTeamName(item, defaultTeamName)).length,
    needsTeamCount: queue.filter(item => item.status !== 'failed' && !hasResolvedTeamName(item, defaultTeamName)).length,
    addedCount: queue.filter(item => item.status === 'success').length,
  }
}
