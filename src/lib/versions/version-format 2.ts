export type VersionStatus = 'uploaded' | 'assigned' | 'evaluating' | 'completed' | 'failed'

export const INITIAL_VERSION_NAME = 'Initial pitch'

export function normalizeVersionName(value: unknown, fallback = INITIAL_VERSION_NAME): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : fallback
}

export function formatVersionName(value: string | null | undefined, order?: number | null): string {
  const normalized = normalizeVersionName(value)
  if (normalized.toLowerCase() === 'main branch') return INITIAL_VERSION_NAME
  if (normalized.toLowerCase() === 'initial pitch') {
    return order && order > 1 ? `Version ${order}` : INITIAL_VERSION_NAME
  }
  const branchMatch = normalized.match(/^branch\s+(\d+)$/i)
  if (branchMatch) return `Version ${Math.max(2, Number(branchMatch[1]))}`
  const revisionMatch = normalized.match(/^revision\s+(\d+)$/i)
  if (revisionMatch) return `Version ${Number(revisionMatch[1]) + 1}`
  if (!value && order && order > 1) return `Version ${order}`
  return normalized
}

export function getNextVersionName(currentCount: number): string {
  return currentCount <= 0 ? INITIAL_VERSION_NAME : `Version ${currentCount + 1}`
}

export function formatVersionStatus(status: VersionStatus | string): string {
  switch (status) {
    case 'uploaded':
      return 'Ready'
    case 'assigned':
      return 'Queued'
    case 'evaluating':
      return 'Evaluating'
    case 'completed':
      return 'Report ready'
    case 'failed':
      return 'Needs attention'
    default:
      return 'In progress'
  }
}
