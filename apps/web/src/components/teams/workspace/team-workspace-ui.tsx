'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageFrame } from '@/components/layout/page-frame'
import { PageState } from '@/components/layout/page-state'
import { ContentState } from '@/components/layout/content-state'
import { SectionHeading } from '@/components/layout/section-heading'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { cn } from '@/lib/utils'
import { NAVIGATION_CONFIG } from '@/lib/workspace/navigation/config'
import type { CohortDetail, TeamSection } from '@/lib/workspace/team-workspace/contracts'

const sections: Array<{ key: TeamSection; label: string; suffix: string }> = [
  { key: 'overview', label: 'Overview', suffix: '' },
  { key: 'submissions', label: 'Submissions', suffix: '/submissions' },
  { key: 'leaderboard', label: 'Leaderboard', suffix: '/leaderboard' },
  { key: 'rubric', label: 'Rubric', suffix: '/rubric' },
  { key: 'analysis', label: 'Analysis', suffix: '/analysis' },
  { key: 'members', label: 'People', suffix: '/members' },
  { key: 'settings', label: 'Setup', suffix: '/settings' },
]

const REVIEW_LABELS: Record<string, string> = { ai: 'AI review', human: 'Human review', hybrid: 'AI + human review' }

function accessLabel(cohort: CohortDetail) {
  if (cohort.access_role === 'super_admin') return 'System admin'
  if (cohort.can_manage || cohort.access_role === 'team_admin') return 'Manager'
  if (cohort.access_role === 'evaluator') return 'Evaluator'
  if (cohort.access_role === 'entrepreneur') return 'Submitter'
  return 'Member'
}

export function TeamDetailShell({ cohort, active, actions, children }: {
  cohort: CohortDetail
  active: TeamSection
  actions?: ReactNode
  children: ReactNode
}) {
  // Rubric is the names-hidden research study: system admins (or labs) only.
  // Its page still opens by URL for team managers.
  const showRubric = cohort.access_role === 'super_admin' || NAVIGATION_CONFIG.showLabs
  const visibleSections = (cohort.can_manage ? sections : sections.filter(section => section.key === 'overview' || section.key === 'submissions'))
    .filter(section => section.key !== 'rubric' || showRubric || active === 'rubric')
  const reviewMode = cohort.evaluation_mode_policy === 'locked' && cohort.locked_evaluation_mode
    ? REVIEW_LABELS[cohort.locked_evaluation_mode] ?? 'Review'
    : 'Submitter picks review type'
  const closes = cohort.submission_closes_at
    ? `Submissions close ${new Date(cohort.submission_closes_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
    : null
  return (
    <PageFrame width="wide" contentClassName="@container min-w-0 space-y-4">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <Button asChild variant="ghost" size="icon" className="mt-0.5 size-7 shrink-0 text-muted-foreground">
            <Link href="/user/teams"><ArrowLeft className="size-4" /><span className="sr-only">Back to teams</span></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="break-words text-[1.875rem] font-black leading-8 tracking-[-0.04em]">{cohort.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted-foreground">
              <strong className="text-foreground">{accessLabel(cohort)}</strong>
              {typeof cohort.member_count === 'number' ? <span>{cohort.member_count} members</span> : null}
              <span>{reviewMode}</span>
              {closes ? <span>{closes}</span> : null}
            </div>
            {cohort.description ? <span className="sr-only">{cohort.description}</span> : null}
          </div>
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </header>
      <nav aria-label="Team navigation" className="inline-flex max-w-full min-w-0 items-center gap-1 overflow-x-auto rounded-[var(--radius-control)] bg-muted p-1 align-top">
        {visibleSections.map(section => (
          <Link
            key={section.key}
            href={`/user/teams/${cohort.cohort_id}${section.suffix}`}
            prefetch
            aria-current={active === section.key ? 'page' : undefined}
            className={cn(
              'shrink-0 rounded-[0.5rem] px-[1.35rem] py-2.5 text-xs font-semibold text-muted-foreground transition-colors duration-200 hover:bg-card hover:text-foreground',
              active === section.key && 'bg-card text-foreground shadow-[inset_0_0_0_1px_var(--foreground)]'
            )}
          >{section.label}</Link>
        ))}
      </nav>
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
    <section className={cn('min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-card-foreground', className)}>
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
    <TeamDetailShell cohort={cohort} active="overview">
      <ContentState
        kind="forbidden"
        level={2}
        title="Manager access required"
        description="Team setup, people, and analytics are available to team managers. You can still open the overview and submissions."
        action={<Button asChild><Link href={`/user/teams/${cohort.cohort_id}`}>Back to overview</Link></Button>}
      />
    </TeamDetailShell>
  )
}

export function TeamPageSkeleton({ label }: { label: string }) {
  return <PageLoadingSkeleton label={label} width="wide" statCount={4} actionCount={1}><SkeletonPanel rows={3} /></PageLoadingSkeleton>
}
