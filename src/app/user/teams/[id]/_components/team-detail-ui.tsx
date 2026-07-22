'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeft, Download, LockKeyhole, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { authFetch } from '@/lib/api-client'
import { cn } from '@/lib/utils'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import type { TeamSettingsCohort } from '@/components/teams/team-settings-panel'

export type TeamSection = 'overview' | 'submissions' | 'analysis' | 'members' | 'settings'

export type CohortDetail = TeamSettingsCohort & {
  description?: string | null
  member_count?: number
  access_role?: 'super_admin' | 'team_admin' | 'entrepreneur' | 'evaluator' | 'member' | null
  can_manage?: boolean
}

export type AnalyticsSummary = {
  totalDecks: number
  totalJobs?: number
  totalAssignments?: number
  entrepreneurCount: number
  evaluatorCount: number
  totalReports: number
  averageScore: number | null
  scoreStdDev: number | null
  passRate: number | null
  recommendedRate: number | null
  scoreScaleMax: number
  scoreTrend: Array<{ date: string; avgScore: number | null; reports: number }>
  scoreDistribution: Array<{ range: string; count: number }>
  criteriaPerformance: Array<{ criterion: string; label: string; average: number | null; stdDev: number | null; count: number }>
  decisionBreakdown: Array<{ decision: string; label: string; count: number; color: string }>
  evaluatorComparison: Array<{ key: string; label: string; evaluations: number; average: number | null; stdDev: number | null }>
  recentReports?: Array<{
    report_id: string
    deck_id: string
    team_name?: string | null
    average_score: number | null
    pass_rate: number | null
    decision: string
    created_at: string
  }>
}

export type DeckRow = {
  deck_id: string
  cohort_id?: string | null
  version?: string | null
  branch_name?: string | null
  branch_order?: number | null
  status: string
  file_url?: string | null
  content_type?: 'pdf' | 'image' | 'video' | null
  source_type?: 'upload' | 'external_url' | null
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  created_at: string
  team_name?: string | null
  pitch_video_url?: string | null
  pitch_video_status?: 'submitted' | 'missing'
  average_score?: number | null
  scale_max?: number | null
  evaluation_count?: number | null
  pass_rate?: string | null
  latest_report_at?: string | null
  evaluation_source?: string | null
  teams?: { team_name?: string | null } | Array<{ team_name?: string | null }> | null
}

export type Member = {
  member_id: string
  user_id: string
  role: 'entrepreneur' | 'evaluator'
  joined_at: string
  profiles: {
    email?: string | null
    full_name?: string | null
    organization?: string | null
    expertise?: string | null
  } | null
}

const sections: Array<{ key: TeamSection; label: string; href: (id: string) => string }> = [
  { key: 'overview', label: 'Overview', href: (id) => `/user/teams/${id}` },
  { key: 'submissions', label: 'Submissions', href: (id) => `/user/teams/${id}/submissions` },
  { key: 'analysis', label: 'Analysis', href: (id) => `/user/teams/${id}/analysis` },
  { key: 'members', label: 'People', href: (id) => `/user/teams/${id}/members` },
  { key: 'settings', label: 'Setup', href: (id) => `/user/teams/${id}/settings` },
]

function accessLabel(cohort: CohortDetail) {
  if (cohort.access_role === 'super_admin') return 'System admin'
  if (cohort.can_manage || cohort.access_role === 'team_admin') return 'Manager'
  if (cohort.access_role === 'evaluator') return 'Evaluator'
  if (cohort.access_role === 'entrepreneur') return 'Submitter'
  return 'Member'
}

export function TeamDetailShell({
  cohort,
  active,
  actions,
  children,
}: {
  cohort: CohortDetail
  active: TeamSection
  actions?: ReactNode
  children: ReactNode
}) {
  const visibleSections = cohort.can_manage
    ? sections
    : sections.filter((section) => section.key === 'overview' || section.key === 'submissions')

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-3 py-3 text-[#0e0f0c] sm:px-6 sm:py-4 lg:px-8">
      <main className="mx-auto w-full max-w-[1540px] space-y-4">
        <header className="rounded-[22px] border border-[rgba(14,15,12,0.12)] bg-white p-3.5 sm:rounded-[24px] sm:p-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <Link
                  href="/user/teams"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-[rgba(14,15,12,0.14)] bg-white text-[#0e0f0c] transition hover:scale-[1.05] hover:bg-[#e2f6d5]"
                  aria-label="Back to my teams"
                >
                  <ArrowLeft className="size-4" />
                </Link>
                <div className="min-w-0">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h1 className="break-words text-xl font-black tracking-[-0.025em] text-[#0e0f0c]">{cohort.name}</h1>
                    <span className="inline-flex rounded-full bg-[#e2f6d5] px-2.5 py-1 text-[11px] font-black text-[#163300]">
                      {accessLabel(cohort)}
                    </span>
                  </div>
                  {cohort.description?.trim() ? (
                    <p className="mt-1 line-clamp-1 text-xs font-semibold text-[#545752]">{cohort.description}</p>
                  ) : null}
                </div>
              </div>

              {actions ? <div className="grid gap-2 sm:flex sm:flex-wrap sm:justify-start lg:justify-end">{actions}</div> : null}
            </div>

            <nav className="flex max-w-full items-center gap-1 overflow-x-auto rounded-[16px] bg-[#f2f4ee] p-1" aria-label="Team navigation">
              {visibleSections.map((section) => (
                <Link
                  key={section.key}
                  href={section.href(cohort.cohort_id)}
                  prefetch
                  className={cn(
                    'shrink-0 rounded-full px-4 py-2 text-sm font-black transition',
                    active === section.key
                      ? 'bg-[#0e0f0c] text-white'
                      : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                  )}
                >
                  {section.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        {children}
      </main>
    </div>
  )
}

export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 px-1 py-2 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="break-words text-[1.4rem] font-black leading-tight tracking-[-0.025em] sm:text-[1.6rem] md:text-[1.9rem]" title={title}>{title}</h1>
        {description ? <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">{description}</p> : null}
      </div>
      {actions ? <div className="grid gap-2 sm:flex sm:flex-wrap">{actions}</div> : null}
    </div>
  )
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('min-w-0 overflow-hidden rounded-[20px] border border-[rgba(14,15,12,0.12)] bg-white p-4 sm:rounded-[24px] md:p-5', className)}>
      {(title || description || actions) ? (
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            {title ? <h2 className="text-lg font-black leading-tight tracking-[-0.02em] sm:text-xl">{title}</h2> : null}
            {description ? <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">{description}</p> : null}
          </div>
          {actions ? <div className="grid gap-2 sm:flex sm:flex-wrap">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

export function MetricTile({
  label,
  value,
  detail,
  tone = 'default',
}: {
  label: string
  value: ReactNode
  detail?: string
  tone?: 'default' | 'accent'
}) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-[18px] p-3 sm:rounded-[20px] sm:p-4',
        tone === 'accent'
          ? 'bg-[#9fe870] text-[#163300]'
          : 'border border-[rgba(14,15,12,0.10)] bg-white text-[#0e0f0c]'
      )}
    >
      <div className="truncate text-[9px] font-black uppercase tracking-wide opacity-75 sm:text-[11px]">{label}</div>
      <div className="mt-2 text-[1.45rem] font-black leading-none tracking-[-0.045em] sm:text-[1.8rem]">{value}</div>
      {detail ? <div className="mt-1.5 line-clamp-2 text-[10px] font-bold leading-4 opacity-75 sm:mt-2 sm:text-xs">{detail}</div> : null}
    </div>
  )
}

export function StatePill({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'good' | 'warn' | 'bad'
}) {
  const classes = {
    neutral: 'border-[rgba(14,15,12,0.14)] bg-white text-[#454745]',
    good: 'border-transparent bg-[#e2f6d5] text-[#163300]',
    warn: 'border-transparent bg-[#fff1b8] text-[#614900]',
    bad: 'border-transparent bg-[#ffe1df] text-[#8a1f1f]',
  }
  return <span className={cn('inline-flex w-fit rounded-full border px-2.5 py-1 text-xs font-black', classes[tone])}>{children}</span>
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex min-h-[180px] items-center justify-center rounded-[20px] border border-dashed border-[rgba(14,15,12,0.16)] bg-[#fbfcf8] px-4 text-center text-sm font-semibold text-[#454745]">
      {message}
    </div>
  )
}

export function TeamDataError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-4 rounded-[20px] border border-[#e4c86a] bg-[#fff8d9] p-4 text-[#4d3d00] sm:flex-row sm:items-center sm:justify-between" role="alert">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0" />
        <div>
          <p className="text-sm font-black">This information could not be loaded</p>
          <p className="mt-1 text-sm font-semibold">{message}</p>
        </div>
      </div>
      <Button type="button" variant="outline" size="sm" className="min-h-10 bg-white" onClick={onRetry}>
        <RefreshCw className="size-4" />
        Try again
      </Button>
    </div>
  )
}

export function ExportCsvButton({ cohortId }: { cohortId: string }) {
  const [exporting, setExporting] = useState(false)

  const exportCsv = async () => {
    setExporting(true)
    try {
      const res = await authFetch(`/api/exports/evaluations?cohort_id=${cohortId}`)
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to export CSV')
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `team-evaluations-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to export CSV')
    } finally {
      setExporting(false)
    }
  }

  return (
    <Button type="button" variant="outline" onClick={exportCsv} disabled={exporting}>
      <Download className="size-4" />
      {exporting ? 'Exporting...' : 'Export CSV'}
    </Button>
  )
}

export function TeamNotFound({
  message = 'This team could not be opened.',
  onRetry,
}: {
  message?: string
  onRetry?: () => void
}) {
  return (
    <div className="min-h-screen bg-[#fbfcf8] px-4 py-4 text-[#0e0f0c]">
      <main className="mx-auto w-full max-w-[960px]">
        <Panel>
          <div className="py-10 text-center">
            <h1 className="text-2xl font-black">Unable to open team</h1>
            <p className="mt-2 text-sm font-semibold text-[#454745]">{message}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {onRetry ? (
                <Button type="button" variant="outline" onClick={onRetry}>
                  <RefreshCw className="size-4" />
                  Try again
                </Button>
              ) : null}
              <Button asChild>
                <Link href="/user/teams">Back to my teams</Link>
              </Button>
            </div>
          </div>
        </Panel>
      </main>
    </div>
  )
}

export function TeamManagerOnly({ cohort }: { cohort: CohortDetail }) {
  return (
    <TeamDetailShell cohort={cohort} active="overview">
      <Panel>
        <div className="py-10 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-[#f2f4ee] text-[#454745]">
            <LockKeyhole className="size-5" />
          </div>
          <h1 className="mt-4 text-2xl font-black">Manager access required</h1>
          <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-6 text-[#454745]">
            Team setup, people, and analytics are available to team managers. You can still open the overview and submissions.
          </p>
          <Button asChild className="mt-5">
            <Link href={`/user/teams/${cohort.cohort_id}`}>Back to overview</Link>
          </Button>
        </div>
      </Panel>
    </TeamDetailShell>
  )
}

export function TeamPageSkeleton({ label }: { label: string }) {
  return (
    <PageLoadingSkeleton label={label} maxWidthClassName="max-w-[1540px]" statCount={4} actionCount={1}>
      <SkeletonPanel rows={3} />
    </PageLoadingSkeleton>
  )
}

export function formatScore(value: number | null | undefined, digits = 1) {
  return value === null || value === undefined || Number.isNaN(Number(value)) ? '-' : Number(value).toFixed(digits)
}

export function formatPercent(value: number | null | undefined) {
  return value === null || value === undefined || Number.isNaN(Number(value)) ? '-' : `${Math.round(Number(value))}%`
}

export function formatDate(value?: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

export function roleLabel(role: string) {
  if (role === 'entrepreneur') return 'Submitter'
  if (role === 'evaluator') return 'Evaluator'
  return role
}

export function deckTeamName(deck: DeckRow) {
  const team = Array.isArray(deck.teams) ? deck.teams[0] : deck.teams
  return deck.team_name || team?.team_name || 'Untitled submission'
}

export function deckMaterialLabel(deck: DeckRow) {
  if (deck.content_type === 'video') return deck.source_type === 'external_url' ? 'Video URL' : 'Video'
  if (deck.content_type === 'image') return 'Image'
  return 'PDF'
}

export function reviewModeLabel(mode?: DeckRow['requested_evaluation_mode']) {
  if (mode === 'human') return 'Human'
  if (mode === 'hybrid') return 'AI + Human'
  return 'AI'
}

export function submissionStatusLabel(status: string) {
  if (status === 'uploaded') return 'Uploaded'
  if (status === 'assigned') return 'Assigned'
  if (status === 'evaluating') return 'Evaluating'
  if (status === 'completed') return 'Report ready'
  if (status === 'failed') return 'Failed'
  return status
}

export function submissionStatusTone(status: string): 'neutral' | 'good' | 'warn' | 'bad' {
  if (status === 'completed') return 'good'
  if (status === 'failed') return 'bad'
  if (status === 'assigned' || status === 'evaluating') return 'warn'
  return 'neutral'
}

export function pitchVideoStatus(deck: DeckRow): 'submitted' | 'missing' {
  if (deck.pitch_video_status) return deck.pitch_video_status
  return deck.content_type === 'video' && deck.source_type === 'external_url' ? 'submitted' : 'missing'
}
