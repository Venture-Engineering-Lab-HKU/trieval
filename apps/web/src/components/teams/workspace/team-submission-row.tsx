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
    <Link href={`/user/teams/${cohortId}/submissions/${submission.deck_id}`} aria-label={`Open submission ${deckTeamName(submission)}`} className="block min-w-0 rounded-[var(--radius)] border border-border bg-muted/40 p-4 text-foreground transition-colors hover:bg-secondary">
      <article className="min-w-0 space-y-4">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <Heading className="break-words text-base font-semibold">{deckTeamName(submission)}</Heading>
            <p className="mt-1 text-sm leading-5 text-muted-foreground">{deckMaterialLabel(submission)} · {formatVersionName(submission.branch_name, submission.branch_order)} · Added {formatDate(submission.created_at)}</p>
          </div>
          <ArrowUpRight className="size-5 shrink-0" aria-hidden="true" />
        </div>
        {compact ? <StatePill tone={submissionStatusTone(submission.status)}>{submissionStatusLabel(submission.status)}</StatePill> : (
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="min-w-0"><dt className="mb-1 text-xs text-muted-foreground">Status</dt><dd><StatePill tone={submissionStatusTone(submission.status)}>{submissionStatusLabel(submission.status)}</StatePill></dd></div>
            <div className="min-w-0"><dt className="mb-1 text-xs text-muted-foreground">Mode</dt><dd className="text-sm font-semibold">{reviewModeLabel(submission.requested_evaluation_mode)}</dd></div>
            <div className="min-w-0"><dt className="mb-1 text-xs text-muted-foreground">Result</dt><dd className="text-sm font-semibold">{typeof submission.average_score === 'number' ? `${formatScore(submission.average_score)} / ${submission.scale_max ?? 10}` : 'Not ready'}</dd></div>
            <div className="min-w-0"><dt className="mb-1 text-xs text-muted-foreground">Reviews</dt><dd className="text-sm font-semibold">{submission.evaluation_count ?? '—'}</dd></div>
          </dl>
        )}
      </article>
    </Link>
  )
}
