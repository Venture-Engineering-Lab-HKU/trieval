import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { formatVersionName } from '@/lib/versions/version-format'
import type { DeckRow } from '@/lib/workspace/team-workspace/contracts'
import { deckMaterialLabel, deckTeamName, formatDate, formatScore, reviewModeLabel, submissionStatusLabel, submissionStatusTone } from '@/lib/workspace/team-workspace/presentation'
import { StatePill } from './team-workspace-ui'

export function TeamSubmissionRow({ cohortId, submission, compact = false }: {
  cohortId: string; submission: DeckRow; compact?: boolean
}) {
  const Heading = compact ? 'h4' : 'h3'
  return (
    <Link href={`/user/teams/${cohortId}/submissions/${submission.deck_id}`} aria-label={`Open submission ${deckTeamName(submission)}`} className="block min-w-0 border-b border-border px-1 py-3 text-foreground transition-colors last:border-b-0 hover:bg-muted/40">
      <article className="min-w-0">
        <div className={compact ? 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3' : 'grid min-w-0 gap-3 md:grid-cols-[minmax(14rem,1fr)_7rem_7rem_6rem_6rem_5rem_2rem] md:items-center'}>
          <div className="min-w-0 flex-1">
            <Heading className="break-words text-sm font-semibold">{deckTeamName(submission)}</Heading>
            <p className="mt-0.5 text-[0.6875rem] leading-4 text-muted-foreground">{deckMaterialLabel(submission)} · {formatVersionName(submission.branch_name, submission.branch_order)}</p>
          </div>
          {compact ? <>
            <div className="text-right"><StatePill tone={submissionStatusTone(submission.status)}>{submissionStatusLabel(submission.status)}</StatePill></div>
            <div className="flex items-center gap-2 text-sm font-black tabular-nums">{typeof submission.average_score === 'number' ? formatScore(submission.average_score) : '—'}<ArrowUpRight className="size-4 rounded-full bg-primary p-0.5" aria-hidden="true" /></div>
          </> : <>
            <span className="text-xs font-medium">{formatVersionName(submission.branch_name, submission.branch_order)}</span>
            <span className="text-xs font-medium">{reviewModeLabel(submission.requested_evaluation_mode)}</span>
            <StatePill tone={submissionStatusTone(submission.status)}>{submissionStatusLabel(submission.status)}</StatePill>
            <span className="text-sm font-black tabular-nums">{typeof submission.average_score === 'number' ? formatScore(submission.average_score) : '—'}</span>
            <time className="text-xs font-semibold text-muted-foreground" dateTime={submission.latest_report_at ?? submission.created_at}>{formatDate(submission.latest_report_at ?? submission.created_at)}</time>
            <ArrowUpRight className="size-5 shrink-0 rounded-full bg-primary p-1" aria-hidden="true" />
          </>}
        </div>
      </article>
    </Link>
  )
}
