'use client'

import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowUpRight,
  Clock3,
  FileText,
  Gauge,
  Layers3,
  Target,
  UserRound,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { Badge } from '@/components/ui/badge'
import { useRequireRole } from '@/hooks/use-require-role'
import { fetchTeamAdminCohorts, type TeamAdminCohortRow } from '@/lib/team-admin-cohorts-client'

interface AnalyticsData {
  totalDecks: number
  totalJobs: number
  totalAssignments: number
  entrepreneurCount: number
  evaluatorCount: number
  averageScore: number | null
  recommendedRate: number | null
  recentActivity: Array<{
    deck_id: string
    team_name: string
    version: string
    status: string
    created_at: string
  }>
}

const emptyAnalyticsData: AnalyticsData = {
  totalDecks: 0,
  totalJobs: 0,
  totalAssignments: 0,
  entrepreneurCount: 0,
  evaluatorCount: 0,
  averageScore: null,
  recommendedRate: null,
  recentActivity: [],
}

function statusTone(status: string) {
  switch (status) {
    case 'completed':
      return 'bg-[#e2f6d5] text-[#163300] hover:bg-[#e2f6d5]'
    case 'evaluating':
    case 'assigned':
      return 'bg-[#fff7d6] text-[#5a4700] hover:bg-[#fff7d6]'
    case 'failed':
      return 'bg-[#fde8e8] text-[#8a1f1f] hover:bg-[#fde8e8]'
    default:
      return 'bg-white text-[#454745] hover:bg-white'
  }
}

function formatScore(value: number | null) {
  return value === null ? '—' : value.toFixed(1)
}

function formatPercent(value: number | null) {
  return value === null ? '—' : `${Math.round(value)}%`
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function clampPercent(value: number) {
  return Math.max(8, Math.min(100, Math.round(value)))
}

function teamModeLabel(team: TeamAdminCohortRow) {
  if (team.evaluation_mode_policy === 'locked') {
    return `Locked · ${team.locked_evaluation_mode ?? 'set mode'}`
  }
  return 'Flexible mode'
}

function MetricCard({
  label,
  value,
  detail,
  icon,
  tone = 'light',
}: {
  label: string
  value: string | number
  detail: string
  icon: ReactNode
  tone?: 'light' | 'dark' | 'accent'
}) {
  const styles =
    tone === 'dark'
      ? {
          card: 'border-white/10 bg-white/5 text-white',
          label: 'text-white/55',
          iconWrap: 'bg-white/10',
          detail: 'text-white/68',
        }
      : tone === 'accent'
        ? {
            card: 'border-[#a7ef7a] bg-[#9fe870] text-[#163300]',
            label: 'text-[#163300]/70',
            iconWrap: 'bg-[#163300]/10',
            detail: 'text-[#163300]/80',
          }
        : {
            card: 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] text-[#0e0f0c]',
            label: 'text-[#454745]',
            iconWrap: 'bg-white',
            detail: 'text-[#454745]',
          }

  return (
    <div className={`rounded-[22px] border p-4 ${styles.card}`}>
      <div className="flex items-start justify-between gap-3">
        <div className={`text-[11px] font-black uppercase tracking-[0.16em] ${styles.label}`}>{label}</div>
        <div className={`grid size-9 place-items-center rounded-full ${styles.iconWrap}`}>
          {icon}
        </div>
      </div>
      <div className="mt-3 text-3xl font-black leading-none">{value}</div>
      <p className={`mt-1 text-xs font-semibold ${styles.detail}`}>{detail}</p>
    </div>
  )
}

export default function TeamAdminDashboard() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin', 'team_admin'])
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [teams, setTeams] = useState<TeamAdminCohortRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!authorized) return
    void load()
  }, [authorized])

  const load = async () => {
    setLoading(true)
    try {
      const [nextTeams, analyticsRes] = await Promise.all([
        fetchTeamAdminCohorts(),
        authFetch('/api/admin/analytics?compact=1').catch(() => null),
      ])

      setTeams(nextTeams)
      if (!analyticsRes?.ok) {
        setData(emptyAnalyticsData)
        return
      }

      const analyticsPayload = (await analyticsRes.json().catch(() => emptyAnalyticsData)) as AnalyticsData
      setData(analyticsPayload)
    } catch (error) {
      console.error(error)
      setData(emptyAnalyticsData)
      setTeams([])
      toast.error(error instanceof Error ? error.message : 'Failed to load teams')
    } finally {
      setLoading(false)
    }
  }

  if (checking) return <PageLoader label="Loading dashboard" />
  if (!authorized) return null
  if (loading) return <PageLoader label="Loading dashboard" />

  const safeData = data ?? emptyAnalyticsData

  const teamsWithMembers = teams.filter((team) => (team.member_count ?? 0) > 0).length
  const jobsPerEvaluator =
    safeData.evaluatorCount > 0 ? (safeData.totalJobs / safeData.evaluatorCount).toFixed(1) : '0.0'
  const assignmentsPerSubmission =
    safeData.totalDecks > 0 ? (safeData.totalAssignments / safeData.totalDecks).toFixed(1) : '0.0'
  const recentSubmissions = safeData.recentActivity.slice(0, 4)
  const activeStatuses = safeData.recentActivity.filter((item) => item.status === 'assigned' || item.status === 'evaluating').length
  const completedStatuses = safeData.recentActivity.filter((item) => item.status === 'completed').length
  const failedStatuses = safeData.recentActivity.filter((item) => item.status === 'failed').length
  const recentTotal = Math.max(1, safeData.recentActivity.length)
  const topTeams = [...teams]
    .sort((a, b) => (b.member_count ?? 0) - (a.member_count ?? 0))
    .slice(0, 4)
  const largestTeamSize = Math.max(1, ...topTeams.map((team) => team.member_count ?? 0))
  const totalPeople = safeData.entrepreneurCount + safeData.evaluatorCount
  const entrepreneurShare = totalPeople > 0 ? Math.round((safeData.entrepreneurCount / totalPeople) * 100) : 0
  const evaluatorShare = totalPeople > 0 ? 100 - entrepreneurShare : 0
  const pressureScore = clampPercent((Number(jobsPerEvaluator) / 6) * 100)

  return (
    <div className="min-h-screen bg-[#f4f5ef] px-3 py-3 text-[#0e0f0c] sm:px-4 lg:px-5">
      <main className="mx-auto w-full max-w-[1720px] space-y-3">
        <section className="grid gap-3 xl:grid-cols-[minmax(0,1.7fr)_420px]">
          <section className="overflow-hidden rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-[#0d0f0c] p-4 text-white sm:p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-white/8 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-white/70">
                  <Gauge className="size-3.5" />
                  Team dashboard
                </div>
                <h1 className="mt-3 text-[1.85rem] font-black tracking-[-0.05em] sm:text-[2.2rem]">
                  Cohort operations at a glance.
                </h1>
                <p className="mt-2 max-w-[60ch] text-sm font-semibold leading-6 text-white/68">
                  Compact control room for review pressure, submission flow, and team coverage without duplicating the rest of the product.
                </p>
              </div>
              <div className="rounded-[18px] border border-white/10 bg-white/6 px-3 py-2 text-right">
                <div className="text-[10px] font-black uppercase tracking-[0.18em] text-white/50">Live pulse</div>
                <div className="mt-1 text-3xl font-black">{teams.length}</div>
                <div className="text-xs font-semibold text-white/60">active teams</div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <MetricCard
                  label="Entrepreneurs"
                  value={safeData.entrepreneurCount}
                  detail={`${teamsWithMembers} staffed teams`}
                  icon={<UserRound className="size-4 text-white" />}
                  tone="accent"
                />
                <MetricCard
                  label="Evaluators"
                  value={safeData.evaluatorCount}
                  detail={`${jobsPerEvaluator} jobs each`}
                  icon={<Users className="size-4 text-white" />}
                  tone="dark"
                />
                <MetricCard
                  label="Submissions"
                  value={safeData.totalDecks}
                  detail={`${safeData.recentActivity.length} tracked recently`}
                  icon={<FileText className="size-4 text-white" />}
                  tone="dark"
                />
                <MetricCard
                  label="Avg score"
                  value={formatScore(safeData.averageScore)}
                  detail={`Recommended ${formatPercent(safeData.recommendedRate)}`}
                  icon={<Target className="size-4 text-white" />}
                  tone="dark"
                />
              </div>

              <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-[0.16em] text-white/52">Workload pressure</div>
                    <div className="mt-2 text-2xl font-black">{safeData.totalAssignments}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] font-black uppercase tracking-[0.16em] text-white/52">Per submission</div>
                    <div className="mt-2 text-xl font-black">{assignmentsPerSubmission}</div>
                  </div>
                </div>
                <div className="mt-4 h-2 rounded-full bg-white/10">
                  <div className="h-2 rounded-full bg-[#9fe870]" style={{ width: `${pressureScore}%` }} />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs font-semibold text-white/60">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-[0.16em] text-white/42">Open reviews</div>
                    <div className="mt-1 text-sm font-black text-white">{activeStatuses}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-[0.16em] text-white/42">Completed</div>
                    <div className="mt-1 text-sm font-black text-white">{completedStatuses}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-[0.16em] text-white/42">Failed</div>
                    <div className="mt-1 text-sm font-black text-white">{failedStatuses}</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="grid gap-3">
            <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
              <div className="text-[11px] font-black uppercase tracking-[0.16em] text-[#454745]">Recent status mix</div>
              <div className="mt-3 space-y-3">
                {[
                  { label: 'Completed', value: completedStatuses, tone: 'bg-[#9fe870]' },
                  { label: 'In review', value: activeStatuses, tone: 'bg-[#ffd86a]' },
                  { label: 'Failed', value: failedStatuses, tone: 'bg-[#f6a3a3]' },
                ].map((item) => (
                  <div key={item.label}>
                    <div className="flex items-center justify-between gap-3 text-xs font-semibold">
                      <span>{item.label}</span>
                      <span>{item.value}</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-[#edf0e7]">
                      <div
                        className={`h-2 rounded-full ${item.tone}`}
                        style={{ width: `${clampPercent((item.value / recentTotal) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-[#eef4df] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-[0.16em] text-[#163300]/70">Team mix</div>
                  <div className="mt-2 text-2xl font-black tracking-[-0.04em] text-[#163300]">
                    {totalPeople || 0}
                  </div>
                  <div className="text-xs font-semibold text-[#163300]/72">people assigned across managed teams</div>
                </div>
                <div className="rounded-[18px] bg-white/70 px-3 py-2 text-right">
                  <div className="text-[10px] font-black uppercase tracking-[0.16em] text-[#163300]/52">Coverage</div>
                  <div className="mt-1 text-xl font-black text-[#163300]">{teamsWithMembers}/{teams.length}</div>
                </div>
              </div>
              <div className="mt-4 h-3 overflow-hidden rounded-full bg-white">
                <div className="h-full bg-[#9fe870]" style={{ width: `${entrepreneurShare}%` }} />
              </div>
              <div className="mt-3 flex items-center justify-between text-xs font-semibold text-[#163300]/80">
                <span>{entrepreneurShare}% entrepreneurs</span>
                <span>{evaluatorShare}% evaluators</span>
              </div>
            </section>
          </div>
        </section>

        <section className="grid gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.95fr)]">
          <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-[#f3f5ee] px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-[#454745]">
                  <Clock3 className="size-3.5" />
                  Recent submissions
                </div>
                <p className="mt-2 text-sm font-semibold text-[#454745]">
                  Latest flow through evaluation without the full submissions view.
                </p>
              </div>
              <Link href="/team-admin/submissions" className="text-sm font-black text-[#163300] transition hover:text-[#0e0f0c]">
                All submissions
              </Link>
            </div>

            {recentSubmissions.length === 0 ? (
              <div className="mt-4 rounded-[22px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-8 text-center">
                <FileText className="mx-auto size-7 text-[#454745]" />
                <p className="mt-3 text-sm font-semibold text-[#454745]">
                  No completed submissions yet.
                </p>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 xl:grid-cols-2">
                {recentSubmissions.map((item) => (
                  <article
                    key={item.deck_id}
                    className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="truncate text-base font-black">{item.team_name}</div>
                          <span className="rounded-full bg-[#e2f6d5] px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.12em] text-[#163300]">
                            {item.version}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-semibold text-[#454745]">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock3 className="size-3.5" />
                            {formatDate(item.created_at)}
                          </span>
                          <span>{item.status === 'completed' ? 'Ready for readout' : 'In progress'}</span>
                        </div>
                      </div>
                      <Link
                        href={`/team-admin/submissions/${item.deck_id}`}
                        className="grid size-11 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300] transition hover:bg-[#8fe060] hover:scale-105"
                        aria-label={`Open ${item.team_name} report`}
                      >
                        <ArrowUpRight className="size-5" />
                      </Link>
                    </div>
                    <div className="mt-3">
                      <Badge className={`rounded-full px-2.5 py-1 text-[11px] font-black ${statusTone(item.status)}`}>
                        {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                      </Badge>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-[#f3f5ee] px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-[#454745]">
                  <Layers3 className="size-3.5" />
                  Team signal
                </div>
                <p className="mt-2 text-sm font-semibold text-[#454745]">
                  Highest-density teams and their current evaluation setup.
                </p>
              </div>
              <Link href="/team-admin/members" className="text-sm font-black text-[#163300] transition hover:text-[#0e0f0c]">
                My teams
              </Link>
            </div>

            {topTeams.length === 0 ? (
              <div className="mt-4 rounded-[22px] bg-[#fbfcf8] p-6 text-sm font-semibold text-[#454745]">
                No teams loaded yet.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {topTeams.map((team) => (
                  <Link
                    key={team.cohort_id}
                    href={`/team-admin/teams/${team.cohort_id}`}
                    className="block rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 transition hover:border-[#9fe870] hover:bg-white"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-base font-black">{team.name}</div>
                        <div className="mt-1 text-xs font-semibold text-[#454745]">
                          {teamModeLabel(team)}
                        </div>
                      </div>
                      <div className="rounded-full bg-white px-2.5 py-1 text-[11px] font-black text-[#163300]">
                        {team.member_count ?? 0} members
                      </div>
                    </div>
                    <div className="mt-3 h-2 rounded-full bg-white">
                      <div
                        className="h-2 rounded-full bg-[#0d0f0c]"
                        style={{ width: `${clampPercent(((team.member_count ?? 0) / largestTeamSize) * 100)}%` }}
                      />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </section>
      </main>
    </div>
  )
}
