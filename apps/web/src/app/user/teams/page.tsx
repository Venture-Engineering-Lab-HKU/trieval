'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowUpRight, Plus, RefreshCw, X } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonList } from '@/components/layout/page-loading-skeleton'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { fetchUserTeamCohorts, type UserTeamCohortRow } from '@/lib/workspace/user-team-cohorts-client'
import {
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsStatsGrid,
} from '@/components/submissions/submissions-overview'

function TeamRowCard({ cohort }: { cohort: UserTeamCohortRow }) {
  const description = cohort.description?.trim()
  const role = cohort.can_manage
    ? 'Manager'
    : cohort.access_role === 'evaluator'
      ? 'Evaluator'
      : cohort.access_role === 'entrepreneur'
        ? 'Submitter'
        : 'Member'

  return (
    <Link href={`/user/teams/${cohort.cohort_id}`} className="group block">
      <article className="overflow-hidden rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white transition group-hover:-translate-y-0.5 group-hover:shadow-[rgba(14,15,12,0.08)_0_16px_40px] sm:rounded-[30px]">
        <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_150px_130px_auto] lg:items-center">
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-3">
              <h2 className="min-w-0 text-lg font-black leading-tight sm:text-xl">{cohort.name}</h2>
              <div className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e2f6d5] text-[#163300] lg:hidden">
                <ArrowUpRight className="size-4" />
              </div>
            </div>
            <p className="mt-2 line-clamp-2 text-sm font-semibold leading-5 text-[#454745] sm:leading-6">
              {description || 'Team submissions, reviews, and shared evaluation work.'}
            </p>
          </div>

          <div className="grid grid-cols-2 overflow-hidden rounded-[16px] border border-[rgba(14,15,12,0.08)] bg-[#f6f8f3] lg:contents">
            <div className="p-3 lg:p-0">
              <div className="text-[10px] font-black uppercase tracking-[0.08em] text-[#6a6c69] lg:text-xs lg:tracking-normal">Your access</div>
              <div className="mt-1 inline-flex rounded-full bg-[#e2f6d5] px-2.5 py-1 text-xs font-black text-[#163300]">
                {role}
              </div>
            </div>

            <div className="border-l border-[rgba(14,15,12,0.08)] p-3 lg:border-l-0 lg:p-0">
              <div className="text-[10px] font-black uppercase tracking-[0.08em] text-[#6a6c69] lg:text-xs lg:tracking-normal">Members</div>
              <div className="mt-1 text-sm font-black">
                {cohort.member_count ?? 0} {(cohort.member_count ?? 0) === 1 ? 'member' : 'members'}
              </div>
            </div>
          </div>

          <div className="hidden justify-self-end lg:block">
            <div className="grid size-11 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
              <ArrowUpRight className="size-5" />
            </div>
          </div>
        </div>
      </article>
    </Link>
  )
}

export default function UserTeamsPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [cohorts, setCohorts] = useState<UserTeamCohortRow[]>([])
  const [loading, setLoading] = useState(true)
  const [newTeamName, setNewTeamName] = useState('')
  const [newTeamDescription, setNewTeamDescription] = useState('')
  const [creatingTeam, setCreatingTeam] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      setCohorts(await fetchUserTeamCohorts())
    } catch (error) {
      console.error(error)
      setLoadError(error instanceof Error ? error.message : 'Teams could not be loaded')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }
    void load()
  }, [authLoading, load, router, user])

  const createTeam = async (event: FormEvent<HTMLFormElement>) => {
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
      setShowCreateModal(false)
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
    managed: cohorts.filter((cohort) => cohort.can_manage).length,
  }), [cohorts])

  if (authLoading) return <PageLoader label="Loading teams" />
  if (!user) return null
  if (loading) {
    return (
      <PageLoadingSkeleton label="Loading teams" statCount={2} actionCount={1}>
        <SkeletonList rows={3} columns={2} />
      </PageLoadingSkeleton>
    )
  }

  return (
    <SubmissionsPageShell>
      <SubmissionsHero
        title="My teams"
        description="Open teams you manage or have joined from one place."
        actions={(
          <Button type="button" onClick={() => setShowCreateModal(true)}>
            <Plus className="size-4" />
            New team
          </Button>
        )}
      >
        <SubmissionsStatsGrid
          columnsClassName="grid-cols-2"
          items={[
            { label: 'Teams', value: totals.teams },
            { label: 'Managed by you', value: totals.managed },
          ]}
        />
      </SubmissionsHero>

      {loadError ? (
        <div className="flex flex-col gap-4 rounded-[22px] border border-[#e4c86a] bg-[#fff8d9] p-4 text-[#4d3d00] sm:flex-row sm:items-center sm:justify-between" role="alert">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="text-sm font-black">Teams could not be loaded</p>
              <p className="mt-1 text-sm font-semibold">{loadError}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" className="min-h-10 bg-white" onClick={() => void load()}>
            <RefreshCw className="size-4" />
            Try again
          </Button>
        </div>
      ) : null}

      <section>
        {!loadError && cohorts.length === 0 ? (
          <div className="rounded-[30px] border border-dashed border-[rgba(14,15,12,0.18)] bg-white px-6 py-12 text-center">
            <h2 className="text-xl font-black">No teams yet</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-6 text-[#454745]">
              Create a team for shared submissions, or accept an invitation to join an existing team.
            </p>
            <div className="mt-5">
              <Button type="button" onClick={() => setShowCreateModal(true)}>
                <Plus className="size-4" />
                New team
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            {cohorts.map((cohort) => (
              <TeamRowCard key={cohort.cohort_id} cohort={cohort} />
            ))}
          </div>
        )}
      </section>

      {showCreateModal ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0e0f0c]/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-team-title"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={createTeam}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[92dvh] w-full max-w-[620px] overflow-y-auto rounded-t-[28px] border border-[rgba(14,15,12,0.10)] bg-white shadow-[rgba(14,15,12,0.24)_0_28px_80px] sm:rounded-[30px]"
          >
            <div className="flex items-center justify-between border-b border-[rgba(14,15,12,0.10)] px-4 py-4 sm:px-5">
              <div>
                <h2 id="create-team-title" className="text-xl font-black sm:text-2xl">New team</h2>
                <p className="mt-1 text-xs font-semibold text-[#626461] sm:hidden">Create a shared space for submissions and reviews.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="grid size-11 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-white text-[#0e0f0c] transition hover:bg-[#e2f6d5]"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-4 p-4 sm:p-5">
              <Input
                value={newTeamName}
                onChange={(event) => setNewTeamName(event.target.value)}
                placeholder="Team name"
                className="h-12 rounded-[10px] px-4 font-semibold"
                disabled={creatingTeam}
                autoFocus
                required
              />
              <Textarea
                value={newTeamDescription}
                onChange={(event) => setNewTeamDescription(event.target.value)}
                placeholder="Description (optional)"
                className="min-h-[132px] resize-y rounded-[10px] px-4 py-3 text-sm font-semibold leading-6 shadow-xs"
                disabled={creatingTeam}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[rgba(14,15,12,0.10)] bg-[#f6f8f3] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:flex sm:justify-end sm:px-5 sm:pb-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateModal(false)}
                disabled={creatingTeam}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creatingTeam || !newTeamName.trim()}>
                <Plus className="size-4" />
                {creatingTeam ? 'Creating...' : 'Create'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </SubmissionsPageShell>
  )
}
