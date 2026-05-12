'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  ArrowRight,
  FileText,
  Users,
} from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { CohortStatsCards } from '@/components/cohort-stats-cards'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'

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

type CohortRow = {
  cohort_id: string
  name: string
  description?: string | null
  member_count?: number
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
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

const QUICK_LINKS = [
  { href: '/team-admin/submissions', label: 'Submissions', icon: <FileText className="size-4" /> },
  { href: '/team-admin/members', label: 'My teams', icon: <Users className="size-4" /> },
  { href: '/team-admin/analytics', label: 'Analytics', icon: <Activity className="size-4" /> },
]

export default function TeamAdminDashboard() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [teams, setTeams] = useState<CohortRow[]>([])
  const [newTeamName, setNewTeamName] = useState('')
  const [creatingTeam, setCreatingTeam] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    void load()
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      const res = await authFetch('/api/admin/analytics')
      if (!res.ok) throw new Error('Failed to load analytics')
      const payload = (await res.json()) as AnalyticsData
      setData(payload)

      const cohortsRes = await authFetch('/api/cohorts')
      if (cohortsRes.ok) {
        const cohortsPayload = await cohortsRes.json()
        setTeams(cohortsPayload.cohorts || [])
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const createTeam = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!newTeamName.trim()) return

    setCreatingTeam(true)
    try {
      const res = await authFetch('/api/cohorts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newTeamName.trim(), program_type: 'other' }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to create team')
      setNewTeamName('')
      toast.success('Team created')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create team')
    } finally {
      setCreatingTeam(false)
    }
  }

  if (loading) return <PageLoader label="Loading dashboard" />

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1440px] space-y-5">

        {/* ── Header ───────────────────────────────────────────────── */}
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6 md:p-7">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#e2f6d5] px-3 py-1 text-xs font-black text-[#163300]">
                Program Lead
              </div>
              <h1 className="mt-3 text-4xl font-black leading-none tracking-normal md:text-5xl">
                Team Dashboard
              </h1>
              <p className="mt-3 max-w-xl text-sm font-semibold leading-6 text-[#454745]">
                Your cohort&apos;s live overview — members, submissions, and evaluation progress.
              </p>
            </div>
            <Link href="/team-admin/submissions">
              <Button className="h-11 rounded-full px-7 font-black">
                View submissions
                <ArrowRight className="ml-2 size-4" />
              </Button>
            </Link>
          </div>

          {/* Stats cards */}
          <div className="mt-6">
            {data ? (
              <CohortStatsCards
                stats={{
                  totalDecks: data.totalDecks,
                  entrepreneurCount: data.entrepreneurCount,
                  evaluatorCount: data.evaluatorCount,
                  averageScore: data.averageScore,
                  recommendedRate: data.recommendedRate,
                }}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {['Entrepreneurs', 'Evaluators', 'Submissions', 'Avg score'].map((l) => (
                  <div key={l} className="rounded-[22px] bg-[#fbfcf8] p-5 animate-pulse">
                    <div className="h-3 w-24 rounded bg-[#e5e7e4]" />
                    <div className="mt-4 h-9 w-12 rounded bg-[#e5e7e4]" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">

          {/* ── Recent activity ───────────────────────────────────── */}
          <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
            <div className="flex items-center gap-2">
              <Activity className="size-5 text-[#454745]" />
              <h2 className="text-2xl font-black">Recent submissions</h2>
            </div>

            {!data || data.recentActivity.length === 0 ? (
              <div className="mt-6 rounded-[22px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-8 text-center">
                <FileText className="mx-auto size-8 text-[#454745]" />
                <p className="mt-3 text-sm font-semibold text-[#454745]">
                  No completed submissions yet. Upload a deck to get started.
                </p>
                <Link href="/admin/upload">
                  <Button className="mt-4 rounded-full px-6 font-black" size="sm">
                    Upload PDF
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="mt-5 space-y-2">
                {data.recentActivity.map((item) => (
                  <Link
                    key={item.deck_id}
                    href={`/admin/decks/${item.deck_id}/results`}
                    className="grid items-center gap-3 rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3 transition hover:border-[#9fe870] md:grid-cols-[minmax(0,1fr)_auto_auto]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-black">{item.team_name}</div>
                      <div className="mt-0.5 text-xs font-bold text-[#454745]">
                        {new Date(item.created_at).toLocaleDateString()}
                      </div>
                    </div>
                    <span className="font-black text-sm text-[#454745]">{item.version}</span>
                    <Badge className={`rounded-full text-xs font-black ${statusTone(item.status)}`}>
                      {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                    </Badge>
                  </Link>
                ))}
                <div className="pt-2">
                  <Link href="/team-admin/submissions">
                    <Button variant="outline" size="sm" className="rounded-full font-black">
                      View all submissions
                      <ArrowRight className="ml-1.5 size-3.5" />
                    </Button>
                  </Link>
                </div>
              </div>
            )}
          </section>

          {/* ── Quick nav ─────────────────────────────────────────── */}
          <div className="space-y-4">
            <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
              <h2 className="text-xl font-black">Managed teams</h2>
              <form onSubmit={createTeam} className="mt-4 flex gap-2">
                <Input
                  value={newTeamName}
                  onChange={(event) => setNewTeamName(event.target.value)}
                  placeholder="New team name"
                  className="h-11 rounded-full font-semibold"
                />
                <Button type="submit" disabled={creatingTeam || !newTeamName.trim()} className="h-11 shrink-0 rounded-full font-black">
                  {creatingTeam ? 'Creating...' : 'Create'}
                </Button>
              </form>
              <div className="mt-4 space-y-2">
                {teams.length === 0 ? (
                  <div className="rounded-[18px] bg-[#fbfcf8] px-4 py-3 text-sm font-semibold text-[#454745]">
                    Create your first team to start inviting members and collecting submissions.
                  </div>
                ) : (
                  teams.map((team) => (
                    <div key={team.cohort_id} className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3">
                      <div className="font-black">{team.name}</div>
                      <div className="mt-1 text-xs font-bold text-[#454745]">
                        {team.member_count || 0} members · {team.evaluation_mode_policy === 'locked' ? `Locked to ${team.locked_evaluation_mode}` : 'Mode selectable'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
              <h2 className="text-xl font-black">Quick access</h2>
              <div className="mt-4 space-y-2">
                {QUICK_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="flex items-center justify-between rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3 transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-[#454745]">{link.icon}</span>
                      <span className="font-black">{link.label}</span>
                    </div>
                    <ArrowRight className="size-4 text-[#454745]" />
                  </Link>
                ))}
              </div>
            </section>

            {/* Pipeline summary */}
            {data && (
              <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
                <h2 className="text-xl font-black">Pipeline</h2>
                <div className="mt-4 space-y-2">
                  {[
                    { label: 'Total submissions', value: data.totalDecks },
                    { label: 'Evaluation jobs', value: data.totalJobs },
                    { label: 'Human assignments', value: data.totalAssignments },
                    {
                      label: 'Recommended rate',
                      value: data.recommendedRate !== null ? `${data.recommendedRate}%` : '—',
                    },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-center justify-between rounded-[18px] bg-[#fbfcf8] px-4 py-3">
                      <span className="text-sm font-black text-[#454745]">{label}</span>
                      <span className="font-black">{value}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
