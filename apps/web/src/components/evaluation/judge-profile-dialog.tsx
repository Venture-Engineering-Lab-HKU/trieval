import { X } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import { firstText, formatScore, formatVote, reviewerName } from '@/lib/evaluation/reports/results-view'

export function JudgeProfileDialog({ report, index, onClose }: { report: EvaluationResultsReport; index: number; onClose: () => void }) {
  const details = [
    ['Lens', firstText(report.judge_personality, report.judge_expertise, report.judge_title)],
    ['Score in this report', `${formatScore(report.overall_score)} average · ${report.pass_fail ? 'would back it' : 'would pass'}`],
    ['Recommendation', report.pass_fail ? 'Recommended' : 'Not recommended'],
    ['In their words', report.comments || report.feedback_cons || report.feedback_pros],
    ['Role', firstText(report.judge_title, report.assignment_type === 'human' ? 'Human reviewer' : 'Reviewer')],
    ['Firm', report.judge_firm], ['Focus', report.judge_expertise],
    ['Experience', report.judge_years_in_vc ? `${report.judge_years_in_vc} years` : null], ['Vote', formatVote(report.recommend_vote, report.pass_fail)],
  ]
  return (
    <Dialog label="Judge profile" onClose={onClose} closeOnBackdrop className="w-[min(40rem,calc(100vw-2rem))] max-w-none">
      <div className="p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><h2 className="break-words text-xl font-bold">{reviewerName(report, index)}</h2><p className="mt-1 text-sm font-semibold text-muted-foreground">{firstText(report.judge_title, report.judge_firm, report.judge_id || 'Reviewer')}</p></div>
          <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" onClick={onClose} aria-label="Close judge profile"><X className="size-4" /></Button>
        </div>
        <dl className="mt-5 divide-y divide-border border-y border-border">{details.filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label} className="grid gap-2 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]"><dt className="text-xs font-semibold text-muted-foreground">{label}</dt><dd className="break-words text-sm font-semibold leading-6">{value}</dd></div>)}</dl>
        <footer className="mt-5 flex justify-end"><Button type="button" variant="outline" onClick={onClose}>Close</Button></footer>
      </div>
    </Dialog>
  )
}
