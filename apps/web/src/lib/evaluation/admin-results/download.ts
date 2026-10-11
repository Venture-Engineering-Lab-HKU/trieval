import type { DeckWithTeam } from './contracts'
import type { EvaluationWithJudge } from '@/lib/evaluation/reports/admin-contracts'
import { adminResultsCsv, adminResultsCsvFileName } from './export'

type Target = {
  urls: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>
  anchor: () => Pick<HTMLAnchorElement, 'href' | 'download' | 'click'>
}
export function downloadAdminResultsCsv(
  deck: DeckWithTeam,
  evaluations: EvaluationWithJudge[],
  target: Target = { urls: window.URL, anchor: () => document.createElement('a') },
  date = new Date(),
) {
  const url = target.urls.createObjectURL(new Blob([adminResultsCsv(evaluations)], { type: 'text/csv;charset=utf-8;' }))
  const anchor = target.anchor()
  anchor.href = url
  anchor.download = adminResultsCsvFileName(deck, date)
  anchor.click()
  target.urls.revokeObjectURL(url)
}
