import { X } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import { firstText, formatVote, reviewerName } from '@/lib/evaluation/reports/results-view'

export function JudgeProfileDialog({ report, index, onClose }: { report: EvaluationResultsReport; index: number; onClose: () => void }) {
  const details = [
    ['Role', firstText(report.judge_title, report.assignment_type === 'human' ? 'Human reviewer' : 'Reviewer')],
    ['Firm', report.judge_firm], ['Focus', report.judge_expertise], ['Personality', report.judge_personality],
    ['Experience', report.judge_years_in_vc ? `${report.judge_years_in_vc} years` : null],
    ['Decision', report.pass_fail ? 'Recommended' : 'Not recommended'], ['Vote', formatVote(report.recommend_vote, report.pass_fail)],
  ]
  return (
    <Dialog label="Judge profile" onClose={onClose} closeOnBackdrop className="trieval-width-reading">
      <div className="space-y-5 p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><p className="text-xs text-muted-foreground">{report.judge_id || 'Reviewer'}</p><h2 className="mt-2 break-words text-2xl font-semibold">{reviewerName(report, index)}</h2></div>
          <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" onClick={onClose} aria-label="Close judge profile"><X className="size-4" /></Button>
        </div>
        <dl className="divide-y divide-border">{details.filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label} className="py-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm leading-6">{value}</dd></div>)}</dl>
      </div>
    </Dialog>
  )
}
