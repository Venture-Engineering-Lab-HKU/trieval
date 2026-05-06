export type BranchStatus = 'uploaded' | 'assigned' | 'evaluating' | 'completed' | 'failed'
export type CustomerEvaluationMode = 'ai' | 'human' | 'hybrid'

export const DEFAULT_BRANCH_NAME = 'Initial pitch'

export function normalizeBranchName(value: unknown, fallback = DEFAULT_BRANCH_NAME): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : fallback
}

export function formatPitchFileName(name: string | null | undefined, order?: number | null): string {
  const normalized = normalizeBranchName(name)
  if (normalized.toLowerCase() === 'main branch') return 'Initial pitch'
  const branchMatch = normalized.match(/^branch\s+(\d+)$/i)
  if (branchMatch) return `Revision ${Math.max(1, Number(branchMatch[1]) - 1)}`
  if (!name && order && order > 1) return `Revision ${order - 1}`
  return normalized
}

export function formatEvaluationMode(mode: CustomerEvaluationMode | string | null | undefined): string {
  if (mode === 'human') return 'Human review'
  if (mode === 'hybrid') return 'AI + human review'
  return 'AI evaluation'
}

export function formatBranchStatus(status: BranchStatus | string): string {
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
