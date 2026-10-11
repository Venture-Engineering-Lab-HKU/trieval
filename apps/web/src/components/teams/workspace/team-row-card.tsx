import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import type { UserTeamCohortRow } from '@/lib/workspace/user-team-cohorts-client'
import { StatePill } from './team-workspace-ui'

export function TeamRowCard({ cohort }: { cohort: UserTeamCohortRow }) {
  const role = cohort.can_manage ? 'Manager' : cohort.access_role === 'evaluator' ? 'Evaluator' : cohort.access_role === 'entrepreneur' ? 'Submitter' : 'Member'
  return (
    <Link href={`/user/teams/${cohort.cohort_id}`} aria-label={`Open team ${cohort.name}`} className="group block min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-6 text-card-foreground transition-colors hover:bg-secondary">
      <article className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-semibold">{cohort.name}</h2>
          <p className="mt-2 max-w-prose break-words text-sm leading-6 text-muted-foreground">{cohort.description?.trim() || 'Team submissions, reviews, and shared evaluation work.'}</p>
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
            <div><dt className="mb-1 text-muted-foreground">Your access</dt><dd><StatePill tone="good">{role}</StatePill></dd></div>
            <div><dt className="mb-1 text-muted-foreground">Members</dt><dd>{cohort.member_count ?? '—'} {cohort.member_count === 1 ? 'member' : 'members'}</dd></div>
          </dl>
        </div>
        <ArrowUpRight className="size-5 self-start" aria-hidden="true" />
      </article>
    </Link>
  )
}
