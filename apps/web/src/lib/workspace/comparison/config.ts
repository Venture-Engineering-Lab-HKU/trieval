import type { JudgeAssignmentMode, LLMProvider } from '@/lib/types'
import { isKnownLLMProvider } from '@/lib/llm/llm-providers'

/** @deprecated - use getPanelName(index) for dynamic N-judge support */
export const COMPARISON_GROUP_PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const

/** Generate a panel slot name for any judge index (0-based). */
export function getPanelName(index: number): string {
  return `Panel ${index + 1}`
}

export const COMPARISON_GROUP_JUDGE_ASSIGNMENT_MODES = ['fixed', 'flexible', 'all'] as const
export type ComparisonGroupJudgeAssignmentMode = (typeof COMPARISON_GROUP_JUDGE_ASSIGNMENT_MODES)[number]

export const COMPARISON_GROUP_STATUSES = ['draft', 'running', 'completed', 'failed'] as const
export type ComparisonGroupStatus = (typeof COMPARISON_GROUP_STATUSES)[number]

export function isAllowedComparisonProvider(value: unknown): value is LLMProvider {
  return isKnownLLMProvider(value)
}

export function normalizeComparisonGroupJudgeAssignmentMode(
  value: unknown
): ComparisonGroupJudgeAssignmentMode {
  if (value === 'flexible') return 'flexible'
  if (value === 'all') return 'all'
  return 'fixed'
}

export function isComparisonGroupJudgeAssignmentMode(
  value: unknown
): value is JudgeAssignmentMode {
  return typeof value === 'string' && COMPARISON_GROUP_JUDGE_ASSIGNMENT_MODES.includes(value as JudgeAssignmentMode)
}
