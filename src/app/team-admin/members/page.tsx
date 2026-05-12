'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Plus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  TeamManagementEmptyState,
  TeamManagementHero,
  TeamManagementSection,
  TeamManagementShell,
  TeamManagementStats,
} from '@/components/team-management'

type CohortInfo = {
  cohort_id: string
  name: string
  description?: string | null
  member_count?: number
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

async function fetchMyCohorts(): Promise<CohortInfo[]> {
  const res = await authFetch('/api/cohorts')
  if (!res.ok) return []
  const payload = await res.json()
  return payload.cohorts ?? payload.data ?? []
}

export default function TeamAdminMembersPage() {
  const [cohorts, setCohorts] = useState<CohortInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [newTeamName, setNewTeamName] = useState('')
  const [newTeamDescription, setNewTeamDescription] = useState('')
  const [creatingTeam, setCreatingTeam] = useState(false)

  useEffect(() => {
    void load()
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      setCohorts(await fetchMyCohorts())
    } catch (error) {
      console.error(error)
      toast.error('Failed to load teams')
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
        body: JSON.stringify({
          name: newTeamName.trim(),
          description: newTeamDescription.trim() || null,
          program_type: 'other',
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to create team')
      setNewTeamName('')
      setNewTeamDescription('')
      toast.success('Team created')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create team')
    } finally {
      setCreatingTeam(false)
    }
  }

  const totals = useMemo(() => ({
    teams: cohorts.length,
    members: cohorts.reduce((sum, cohort) => sum + (cohort.member_count ?? 0), 0),
  }), [cohorts])

  if (loading) return <PageLoader label="Loading teams" />

  return (
    <TeamManagementShell>
      <TeamManagementHero
        eyebrow="Program Lead"
        title="My teams"
        description="Create a team here, then open a dedicated full-page team center for settings, members, analytics, and team activity."
      >
        <TeamManagementStats
          items={[
            { label: 'Managed teams', value: totals.teams },
            { label: 'Total members', value: totals.members },
          ]}
          columnsClassName="sm:grid-cols-2"
        />
      </TeamManagementHero>

      <TeamManagementSection title="Create team" description="Set up a new team workspace before inviting members or collecting submissions.">
        <form onSubmit={createTeam} className="grid gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)_auto]">
          <Input
            value={newTeamName}
            onChange={(event) => setNewTeamName(event.target.value)}
            placeholder="Team name"
            className="h-11 rounded-full font-semibold"
            required
          />
          <Input
            value={newTeamDescription}
            onChange={(event) => setNewTeamDescription(event.target.value)}
            placeholder="Description optional"
            className="h-11 rounded-full font-semibold"
          />
          <Button type="submit" disabled={creatingTeam || !newTeamName.trim()} className="h-11 rounded-full px-6 font-black">
            <Plus className="size-4" />
            {creatingTeam ? 'Creating...' : 'Create team'}
          </Button>
        </form>
      </TeamManagementSection>

      <TeamManagementSection title="Team list" description="Open a team to manage it on its own page.">
        {cohorts.length === 0 ? (
          <TeamManagementEmptyState
            title="No teams yet"
            description="Create your first team to start managing workflow, rubric, prompt, members, and analytics."
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {cohorts.map((cohort) => (
              <Link
                key={cohort.cohort_id}
                href={`/team-admin/teams/${cohort.cohort_id}`}
                className="group rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5 transition hover:border-[#9fe870] hover:bg-white"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <div className="grid size-11 place-items-center rounded-full bg-[#e2f6d5]">
                        <Users className="size-5 text-[#163300]" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-lg font-black">{cohort.name}</div>
                        <div className="text-xs font-semibold text-[#454745]">
                          {cohort.member_count ?? 0} members
                        </div>
                      </div>
                    </div>
                    {cohort.description ? (
                      <p className="mt-4 text-sm font-semibold leading-6 text-[#454745]">
                        {cohort.description}
                      </p>
                    ) : null}
                  </div>
                  <ArrowRight className="size-5 shrink-0 text-[#454745] transition group-hover:text-[#163300]" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </TeamManagementSection>
    </TeamManagementShell>
  )
}
