'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageFrame } from '@/components/layout/page-frame'
import { PageState } from '@/components/layout/page-state'
import { ContentState } from '@/components/layout/content-state'
import { SectionHeading } from '@/components/layout/section-heading'
import { PageLoadingSkeleton } from '@/components/layout/page-loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { NAVIGATION_CONFIG } from '@/lib/workspace/navigation/config'
import type { CohortDetail, TeamSection } from '@/lib/workspace/team-workspace/contracts'

// Owner-approved redesign (21 December 2026): a team's tabs are Leaderboard,
// Decks, People and Setup. Analysis and the rubric study keep their addresses.
const sections: Array<{ key: TeamSection; label: string; suffix: string }> = [
  { key: 'leaderboard', label: 'Leaderboard', suffix: '/leaderboard' },
  { key: 'submissions', label: 'Decks', suffix: '/submissions' },
  { key: 'members', label: 'People', suffix: '/members' },
  { key: 'settings', label: 'Setup', suffix: '/settings' },
  { key: 'analysis', label: 'Analysis', suffix: '/analysis' },
  { key: 'rubric', label: 'Rubric', suffix: '/rubric' },
]

const REVIEW_LABELS: Record<string, string> = { ai: 'AI judges', human: 'People score', hybrid: 'AI, then people' }

function accessLabel(cohort: CohortDetail) {
  if (cohort.can_manage || cohort.access_role === 'team_admin' || cohort.access_role === 'super_admin') return 'You manage this team'
  if (cohort.access_role === 'evaluator') return 'You are a judge here'
  if (cohort.access_role === 'entrepreneur') return 'You submit decks here'
  return 'You are a member'
}

export function TeamDetailShell({ cohort, active, actions, children }: {
  cohort: CohortDetail
  active: TeamSection
  actions?: ReactNode
  children: ReactNode
}) {
  // Rubric is the names-hidden research study: system admins (or labs) only.
  // Analysis shows as a tab only while it is open. Both still open by URL.
  const showRubric = cohort.access_role === 'super_admin' || NAVIGATION_CONFIG.showLabs
  const visibleSections = (cohort.can_manage ? sections : sections.filter(section => section.key === 'submissions'))
    .filter(section => (section.key !== 'rubric' || showRubric || active === 'rubric') && (section.key !== 'analysis' || active === 'analysis'))
  const reviewMode = cohort.evaluation_mode_policy === 'locked' && cohort.locked_evaluation_mode
    ? REVIEW_LABELS[cohort.locked_evaluation_mode] ?? 'Review'
    : 'Submitter picks who scores'
  const closes = cohort.submission_closes_at
    ? `${new Date(cohort.submission_closes_at).getTime() <= Date.now() ? 'Closed' : 'Closes'} ${new Date(cohort.submission_closes_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
    : null
  return (
    <PageFrame width="standard" contentClassName="@container min-w-0 space-y-6">
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Link href="/user/teams" className="mb-2.5 inline-flex items-center text-[0.8125rem] font-semibold leading-none text-muted-foreground hover:text-foreground">Teams</Link>
          <h1 className="break-words text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">{cohort.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">
            <span>{accessLabel(cohort)}</span><span aria-hidden="true">·</span>
            <span>{reviewMode}</span>
            {closes ? <><span aria-hidden="true">·</span><span>{closes}</span></> : null}
          </div>
          {cohort.description ? <span className="sr-only">{cohort.description}</span> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
      </header>
      {visibleSections.length > 1 ? (
        <nav aria-label="Team navigation" className="!mt-4 flex max-w-full min-w-0 flex-wrap gap-x-7 border-b border-border">
          {visibleSections.map(section => (
            <Link
              key={section.key}
              href={`/user/teams/${cohort.cohort_id}${section.suffix}`}
              prefetch
              aria-current={active === section.key ? 'page' : undefined}
              className={cn(
                '-mb-px inline-flex h-11 shrink-0 items-center border-b-[3px] border-transparent px-0.5 text-[0.9375rem] font-semibold text-muted-foreground transition-colors hover:text-foreground',
                active === section.key && 'border-foreground font-extrabold text-foreground'
              )}
            >{section.label}</Link>
          ))}
        </nav>
      ) : null}
      {children}
    </PageFrame>
  )
}

export function SectionHeader(props: { title: string; description?: string; actions?: ReactNode }) {
  return <SectionHeading {...props} />
}

export function Panel({ title, description, actions, children, className }: {
  title?: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-6 py-5 text-card-foreground', className)}>
      {title ? <SectionHeading title={title} description={description} actions={actions} level={3} className="mb-4" /> : (
        (description || actions) ? <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><p className="text-sm text-muted-foreground">{description}</p>{actions}</div> : null
      )}
      {children}
    </section>
  )
}

export function MetricTile({ label, value, detail, tone = 'default' }: {
  label: string; value: ReactNode; detail?: string; tone?: 'default' | 'accent'
}) {
  return (
    <div className={cn('min-w-0 border-border bg-card p-3 text-card-foreground', tone === 'accent' && 'text-foreground')}>
      <div className="break-words text-[0.6875rem] font-semibold text-muted-foreground">{label}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-2 break-words text-2xl font-black leading-none tracking-[-0.04em]">{value}
        {detail ? <span className="text-[0.6875rem] font-medium tracking-normal text-muted-foreground">{detail}</span> : null}
      </div>
    </div>
  )
}

export function StatePill({ children, tone = 'neutral' }: {
  children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad'
}) {
  const tones = {
    neutral: 'bg-muted text-foreground',
    good: 'bg-success-surface text-success',
    warn: 'bg-warning text-warning-foreground',
    bad: 'bg-danger-surface text-foreground',
  }
  return <span className={cn('inline-flex max-w-full items-center rounded-[0.4rem] px-2 py-1 text-[0.6875rem] font-bold', tones[tone])}>{children}</span>
}

export function EmptyState({ message }: { message: string }) {
  return <ContentState kind="empty" description={message} />
}

export function TeamDataError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <ContentState kind="unavailable" title="This information could not be loaded" description={message} action={<Button type="button" variant="outline" onClick={onRetry}><RefreshCw className="size-4" />Try again</Button>} />
}

export function TeamNotFound({ message = 'This team could not be opened.', onRetry }: {
  message?: string; onRetry?: () => void
}) {
  return (
    <PageState
      kind="unavailable"
      title="Unable to open team"
      description={message}
      action={<>
        {onRetry ? <Button type="button" variant="outline" onClick={onRetry}><RefreshCw className="size-4" />Try again</Button> : null}
        <Button asChild><Link href="/user/teams">Back to my teams</Link></Button>
      </>}
    />
  )
}

export function TeamManagerOnly({ cohort }: { cohort: CohortDetail }) {
  return (
    <TeamDetailShell cohort={cohort} active="submissions">
      <ContentState
        kind="forbidden"
        level={2}
        title="Only team managers can open this"
        description="The leaderboard, people and setup are for the team's managers. You can still open the team's decks."
        action={<Button asChild><Link href={`/user/teams/${cohort.cohort_id}/submissions`}>Open decks</Link></Button>}
      />
    </TeamDetailShell>
  )
}

export function TeamPageSkeleton({ label }: { label: string }) {
  return (
    <PageLoadingSkeleton label={label} width="standard" statCount={4} actionCount={1}>
      <div aria-hidden="true" className="rounded-[var(--radius-panel)] border border-border px-6 py-2">
        {Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-6 border-b border-border py-4.5 last:border-b-0"><Skeleton className="h-3.5 flex-[3]" /><Skeleton className="h-3.5 flex-1" /><Skeleton className="h-3.5 flex-[2]" /></div>)}
      </div>
    </PageLoadingSkeleton>
  )
}
