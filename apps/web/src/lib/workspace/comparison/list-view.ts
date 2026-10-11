import type { JudgeOption, GroupListItem } from './contracts'
type JudgeAssignmentMode = GroupListItem['judge_assignment_mode']

export function statusLabel(status: GroupListItem['status'] | string) {
  switch (status) {
    case 'completed':
      return 'Report ready'
    case 'running':
      return 'Running'
    case 'failed':
      return 'Needs attention'
    default:
      return 'Draft'
  }
}

export function statusTone(status: GroupListItem['status'] | string) {
  switch (status) {
    case 'completed':
      return 'border-border bg-success-surface text-success'
    case 'running':
      return 'border-border bg-warning/20 text-warning-foreground'
    case 'failed':
      return 'border-border bg-danger-surface text-destructive'
    default:
      return 'border-border bg-card text-muted-foreground'
  }
}

export function formatPanelMode(mode: JudgeAssignmentMode) {
  switch (mode) {
    case 'all':
      return 'All judges'
    case 'flexible':
      return 'Auto assigned'
    case 'fixed':
    default:
      return 'Fixed panel'
  }
}

export function getJudgeSubtitle(judge: JudgeOption) {
  const parts = [judge.title, judge.firm].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : judge.expertise || 'Reviewer persona'
}
