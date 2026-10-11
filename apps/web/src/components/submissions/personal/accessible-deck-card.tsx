'use client'

import { useId } from 'react'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import type { AccessibleDeckRow } from '@/lib/workspace/submissions/personal-directory-contracts'
import { getSubmissionName, getTeamName, modeLabel, statusTone } from '@/lib/workspace/submissions/personal-directory-model'
import { SubmissionStatusBadge } from '../submissions-overview'

// One deck/version, not a grouped submission. Do not imply a latest branch or
// invent a version count from this single record.
export function AccessibleDeckCard({ deck }: { deck: AccessibleDeckRow }) {
  const id = useId()
  const title = getSubmissionName(deck)
  return <Link href={deck.cohort_id ? `/user/teams/${deck.cohort_id}/submissions/${deck.deck_id}` : `/user/team-submissions/${deck.deck_id}`}
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-facts`}
    className="@container group block min-w-0 rounded-[var(--radius-panel)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
    <article className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-card-foreground transition-colors group-hover:border-primary/50">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <h3 id={`${id}-title`} className="min-w-0 break-words text-lg font-semibold">{title}</h3>
        <ArrowUpRight aria-hidden="true" className="size-5 shrink-0 text-primary" />
      </div>
      <dl id={`${id}-facts`} className="mt-4 grid min-w-0 gap-4 @sm:grid-cols-2 @3xl:grid-cols-3">
        <div className="min-w-0"><dt className="text-xs font-semibold text-muted-foreground">Context</dt><dd className="mt-1 break-words text-sm font-semibold">{deck.cohort_id ? getTeamName(deck) : 'Independent'}</dd></div>
        <div className="min-w-0"><dt className="text-xs font-semibold text-muted-foreground">Review type</dt><dd className="mt-1 text-sm font-semibold">{modeLabel(deck.requested_evaluation_mode)}</dd></div>
        <div className="min-w-0"><dt className="text-xs font-semibold text-muted-foreground">Status</dt><dd className="mt-1"><SubmissionStatusBadge label={deck.status.charAt(0).toUpperCase() + deck.status.slice(1)} toneClassName={`${statusTone(deck.status)} max-w-full whitespace-normal break-words font-semibold`} /></dd></div>
        <div className="min-w-0"><dt className="text-xs font-semibold text-muted-foreground">Score</dt><dd className="mt-1 text-sm font-semibold">{deck.average_score !== null && deck.average_score !== undefined ? deck.average_score.toFixed(1) : '—'}</dd></div>
        <div className="min-w-0"><dt className="text-xs font-semibold text-muted-foreground">Added</dt><dd className="mt-1 text-sm font-semibold">{new Date(deck.created_at).toLocaleDateString()}</dd></div>
      </dl>
    </article>
  </Link>
}
