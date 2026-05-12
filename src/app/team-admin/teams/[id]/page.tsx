'use client'

import Link from 'next/link'
import { use, useCallback, useEffect, useState } from 'react'
import { ArrowLeft, BarChart3, FileText, GitCompare, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import {
  TeamManagementEmptyState,
  TeamManagementHero,
  TeamManagementSection,
  TeamManagementShell,
  TeamManagementStats,
} from '@/components/team-management'
import { TeamMembersPanel } from '@/components/team-members-panel'
import { TeamSettingsPanel, type TeamSettingsCohort } from '@/components/team-settings-panel'

type CohortDetail = TeamSettingsCohort & {
  description?: string | null
  member_count?: number
}

type AnalyticsSummary = {
  totalDecks: number
  totalJobs: number
  totalAssignments: number
  averageScore: number | null
  recommendedRate: number | null
}

type ComparisonSummary = {
  group_id: string
  name: string
  status: string
  totals?: {
    total_decks?: number
    completed?: number
    failed?: number
  }
}

export default function TeamAdminTeamDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [cohort, setCohort] = useState<CohortDetail | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null)
  const [comparisons, setComparisons] = useState<ComparisonSummary[]>([])
  const [memberCount, setMemberCount] = useState(0)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [cohortRes, analyticsRes, comparisonsRes, membersRes] = await Promise.all([
        authFetch(`/api/cohorts/${id}`),
        authFetch(`/api/admin/analytics?cohort_id=${id}`),
        authFetch(`/api/comparison-groups?cohort_id=${id}`),
        authFetch(`/api/cohorts/${id}/members`),
      ])

      const cohortPayload = await cohortRes.json().catch(() => ({}))
      if (!cohortRes.ok) throw new Error(cohortPayload.error || 'Failed to load team')
      setCohort(cohortPayload.cohort)

      if (analyticsRes.ok) {
        setAnalytics(await analyticsRes.json())
      } else {
        setAnalytics(null)
      }

      if (comparisonsRes.ok) {
        const comparisonsPayload = await comparisonsRes.json()
        setComparisons(comparisonsPayload.data ?? [])
      } else {
        setComparisons([])
      }

      if (membersRes.ok) {
        const membersPayload = await membersRes.json()
        setMemberCount((membersPayload.members ?? []).length)
      } else {
        setMemberCount(0)
      }
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Failed to load team')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const updateCohort = (updated: TeamSettingsCohort) => {
    setCohort((current) => current ? { ...current, ...updated } : current)
  }

  if (loading) return <PageLoader label="Loading team" />

  if (!cohort) {
    return (
      <TeamManagementShell maxWidthClassName="max-w-[1280px]">
        <TeamManagementEmptyState
          title="Team not found"
          description="This team could not be opened."
          action={
            <Link href="/team-admin/members">
              <Button className="rounded-full font-black">Back to my teams</Button>
            </Link>
          }
        />
      </TeamManagementShell>
    )
  }

  return (
    <TeamManagementShell maxWidthClassName="max-w-[1280px]">
      <Link
        href="/team-admin/members"
        className="inline-flex items-center gap-2 text-sm font-black text-[#454745] transition hover:text-[#0e0f0c]"
      >
        <ArrowLeft className="size-4" />
        My teams
      </Link>

      <TeamManagementHero
        eyebrow="Program Lead"
        title={cohort.name}
        description={cohort.description || 'Team workspace for settings, members, analytics, and comparison activity.'}
      >
        <TeamManagementStats
          items={[
            { label: 'Members', value: memberCount },
            { label: 'Submissions', value: analytics?.totalDecks ?? 0 },
            { label: 'Jobs', value: analytics?.totalJobs ?? 0 },
            { label: 'Avg score', value: analytics?.averageScore ?? '—' },
            { label: 'Recommended', value: analytics?.recommendedRate != null ? `${analytics.recommendedRate}%` : '—' },
          ]}
          columnsClassName="sm:grid-cols-2 xl:grid-cols-5"
        />
      </TeamManagementHero>

      <TeamManagementSection title="Overview" description="This page is the control center for the selected team.">
        <div className="grid gap-3 md:grid-cols-3">
          <Link href="/team-admin/upload" className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 font-black transition hover:border-[#9fe870] hover:bg-white">
            <Upload className="mb-3 size-5 text-[#163300]" />
            Upload submissions
          </Link>
          <Link href="/team-admin/submissions" className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 font-black transition hover:border-[#9fe870] hover:bg-white">
            <FileText className="mb-3 size-5 text-[#163300]" />
            Open submissions
          </Link>
          <Link href={`/team-admin/analytics?cohort_id=${cohort.cohort_id}`} className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 font-black transition hover:border-[#9fe870] hover:bg-white">
            <BarChart3 className="mb-3 size-5 text-[#163300]" />
            Open analytics
          </Link>
        </div>
      </TeamManagementSection>

      <TeamManagementSection title="Settings" description="Configure workflow, rubric, prompt, and guidance for this team.">
        <TeamSettingsPanel cohort={cohort} onCohortUpdate={updateCohort} />
      </TeamManagementSection>

      <TeamManagementSection title="Members" description="Invite and manage entrepreneurs and evaluators for this team.">
        <TeamMembersPanel cohortId={cohort.cohort_id} onCountChange={setMemberCount} />
      </TeamManagementSection>

      <TeamManagementSection title="Analytics summary" description="Quick team-level metrics without leaving the team page.">
        {!analytics ? (
          <TeamManagementEmptyState
            title="No analytics yet"
            description="Analytics will appear after submissions and evaluation activity exist for this team."
          />
        ) : (
          <TeamManagementStats
            items={[
              { label: 'Submissions', value: analytics.totalDecks },
              { label: 'Jobs', value: analytics.totalJobs },
              { label: 'Assignments', value: analytics.totalAssignments },
              { label: 'Avg score', value: analytics.averageScore ?? '—' },
              { label: 'Recommended', value: analytics.recommendedRate != null ? `${analytics.recommendedRate}%` : '—' },
            ]}
            columnsClassName="sm:grid-cols-2 xl:grid-cols-5"
          />
        )}
      </TeamManagementSection>

      <TeamManagementSection title="Comparison groups" description="Recent comparison activity attached to this team.">
        {comparisons.length === 0 ? (
          <TeamManagementEmptyState
            title="No comparison groups"
            description="Comparison groups created for this team will appear here."
          />
        ) : (
          <div className="space-y-2">
            {comparisons.map((group) => (
              <div
                key={group.group_id}
                className="flex items-center justify-between gap-4 rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <GitCompare className="size-4 text-[#163300]" />
                    <div className="truncate font-black">{group.name}</div>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[#454745]">
                    {group.totals?.total_decks ?? 0} decks, {group.totals?.completed ?? 0} completed, {group.totals?.failed ?? 0} failed
                  </div>
                </div>
                <span className="rounded-full bg-white px-3 py-1 text-xs font-black text-[#454745]">
                  {group.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </TeamManagementSection>
    </TeamManagementShell>
  )
}
