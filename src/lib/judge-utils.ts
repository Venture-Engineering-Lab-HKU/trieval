import type { Judge } from '@/lib/types'

const extractNumericId = (judgeId: string) => {
  const numeric = parseInt(judgeId.replace(/\D/g, ''), 10)
  return Number.isNaN(numeric) ? Number.MAX_SAFE_INTEGER : numeric
}

export const sortJudgesById = (judges: Judge[]) =>
  [...judges].sort((a, b) => extractNumericId(a.judge_id) - extractNumericId(b.judge_id))
