'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { PageState } from '@/components/layout/page-state'
import { ContentState } from '@/components/layout/content-state'
import { SectionHeading } from '@/components/layout/section-heading'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { cn } from '@/lib/utils'
import type { CohortDetail, TeamSection } from '@/lib/workspace/team-workspace/contracts'

const sections: Array<{ key: TeamSection; label: string; suffix: string }> = [
  { key: 'overview', label: 'Overview', suffix: '' },
  { key: 'submissions', label: 'Submissions', suffix: '/submissions' },
  { key: 'analysis', label: 'Analysis', suffix: '/analysis' },
  { key: 'members', label: 'People', suffix: '/members' },
  { key: 'settings', label: 'Setup', suffix: '/settings' },
]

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
  const visibleSections = cohort.can_manage ? sections : sections.filter(section => section.key === 'overview' || section.key === 'submissions')
  return (
    <PageFrame width="wide">
      <PageHeader
        eyebrow={<span className="inline-flex flex-wrap items-center gap-2">Team workspace <StatePill tone="good">{accessLabel(cohort)}</StatePill></span>}
        title={cohort.name}
        description={cohort.description?.trim() || undefined}
        actions={actions}
      >
        <Button asChild variant="link" className="mb-3 h-auto min-h-11 px-0">
          <Link href="/user/teams"><ArrowLeft className="size-4" />Back to my teams</Link>
        </Button>
        <nav aria-label="Team navigation" className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-[var(--radius)] bg-muted/50 p-2">
          {visibleSections.map(section => (
            <Link
              key={section.key}
              href={`/user/teams/${cohort.cohort_id}${section.suffix}`}
              prefetch
              aria-current={active === section.key ? 'page' : undefined}
              className={cn('trieval-nav-link shrink-0', active === section.key && 'trieval-nav-link--active')}
            >{section.label}</Link>
          ))}
        </nav>
      </PageHeader>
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
    <section className={cn('min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-card-foreground sm:p-6', className)}>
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
    <div className={cn('min-w-0 rounded-[var(--radius)] border p-4', tone === 'accent' ? 'border-transparent bg-primary text-primary-foreground' : 'border-border bg-card text-card-foreground')}>
      <div className="break-words text-xs font-semibold">{label}</div>
      <div className="mt-2 break-words text-2xl font-semibold leading-tight">{value}</div>
      {detail ? <div className="mt-2 text-xs leading-5">{detail}</div> : null}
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
  return <span className={cn('inline-flex max-w-full items-center rounded-full px-3 py-1 text-xs font-semibold', tones[tone])}>{children}</span>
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
