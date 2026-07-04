import type { Judge } from '@/lib/types'

const extractNumericId = (judgeId: string) => {
  const numeric = parseInt(judgeId.replace(/\D/g, ''), 10)
  return Number.isNaN(numeric) ? Number.MAX_SAFE_INTEGER : numeric
}

export const sortJudgesById = (judges: Judge[]) =>
  [...judges].sort((a, b) => extractNumericId(a.judge_id) - extractNumericId(b.judge_id))

export function formatJudgeDisplayName(judge: Pick<Judge, 'name' | 'role_label'> | { name?: string | null; role_label?: string | null }) {
  const name = judge.name?.trim() || 'Anonymous Judge'
  const role = judge.role_label?.trim()
  return role ? `${name} (${role})` : name
}

export function formatJudgeSubtitle(
  judge: Pick<Judge, 'title' | 'firm' | 'persona_type'> | { title?: string | null; firm?: string | null; persona_type?: string | null }
) {
  return [judge.title, judge.firm]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .join(' · ') || (judge.persona_type === 'legacy' ? 'Legacy judge' : 'Judge')
}
