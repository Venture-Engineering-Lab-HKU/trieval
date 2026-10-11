// Compatibility entry for existing routes, exports and imports.
export { asOne as asSingle } from '@/lib/evaluation/reports/relations'
export { fetchComparisonGroupSummary } from './comparison/summary-client'
export type {
  ComparisonGroupRow,
  ComparisonGroupJudgeRow,
  ComparisonDeckSummary,
  ComparisonGroupSummary,
} from './comparison/summary-contracts'
export {
  getPanelName,
  COMPARISON_GROUP_PANEL_NAMES,
  COMPARISON_GROUP_JUDGE_ASSIGNMENT_MODES,
  COMPARISON_GROUP_STATUSES,
  isAllowedComparisonProvider,
  normalizeComparisonGroupJudgeAssignmentMode,
  isComparisonGroupJudgeAssignmentMode,
  type ComparisonGroupJudgeAssignmentMode,
  type ComparisonGroupStatus,
} from './comparison/config'
