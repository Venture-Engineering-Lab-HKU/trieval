'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowUpRight, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { fetchUserTeamCohorts, type UserTeamCohortRow } from '@/lib/workspace/user-team-cohorts-client'

function TeamRowCard({ cohort }: { cohort: UserTeamCohortRow }) {
  const description = cohort.description?.trim()

  return (
    <Link href={`/user/teams/${cohort.cohort_id}`} className="group block">
      <article className="overflow-hidden rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white transition group-hover:-translate-y-0.5 group-hover:shadow-[rgba(14,15,12,0.08)_0_16px_40px]">
        <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_130px_auto] lg:items-center">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-black">{cohort.name}</h2>
            {description ? (
              <p className="mt-2 truncate text-sm font-semibold text-[#454745]">
                {description}
              </p>
            ) : null}
          </div>

          <div>
            <div className="text-xs font-bold uppercase text-[#454745]">Members</div>
            <div className="mt-1 text-sm font-black">
              {cohort.member_count ?? 0} {(cohort.member_count ?? 0) === 1 ? 'member' : 'members'}
            </div>
          </div>

          <div className="justify-self-start lg:justify-self-end">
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

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }
    void load()
  }, [authLoading, router, user])

  const load = async () => {
    setLoading(true)
    try {
      setCohorts(await fetchUserTeamCohorts())
    } catch (error) {
      console.error(error)
      toast.error('Failed to load teams')
    } finally {
      setLoading(false)
    }
  }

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
    members: cohorts.reduce((sum, cohort) => sum + (cohort.member_count ?? 0), 0),
  }), [cohorts])

  if (authLoading) return <PageLoader label="Loading teams" />
  if (!user) return null
  if (loading) return <PageLoader label="Loading teams" />

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-5 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1680px] space-y-4">
        <header className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-4 md:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-5">
              <h1 className="shrink-0 text-3xl font-black leading-none md:text-4xl">My teams</h1>
              <div className="hidden h-9 w-px bg-[rgba(14,15,12,0.10)] md:block" />
              <dl className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                <div className="rounded-[16px] bg-[#f6f8f3] px-3 py-2">
                  <dt className="text-[10px] font-black uppercase tracking-wide text-[#545752]">Teams</dt>
                  <dd className="mt-0.5 text-lg font-black leading-none">{totals.teams}</dd>
                </div>
                <div className="rounded-[16px] bg-[#f6f8f3] px-3 py-2">
                  <dt className="text-[10px] font-black uppercase tracking-wide text-[#545752]">Members</dt>
                  <dd className="mt-0.5 text-lg font-black leading-none">{totals.members}</dd>
                </div>
              </dl>
            </div>
            <Button type="button" onClick={() => setShowCreateModal(true)}>
              <Plus className="size-4" />
              New team
            </Button>
          </div>
        </header>

        <section>
          {cohorts.length === 0 ? (
            <div className="rounded-[30px] border border-dashed border-[rgba(14,15,12,0.18)] bg-white px-6 py-12 text-center">
              <h2 className="text-xl font-black">No teams yet</h2>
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
      </main>

      {showCreateModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e0f0c]/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-team-title"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={createTeam}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[620px] overflow-hidden rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white shadow-[rgba(14,15,12,0.24)_0_28px_80px]"
          >
            <div className="flex items-center justify-between border-b border-[rgba(14,15,12,0.10)] px-5 py-4">
              <h2 id="create-team-title" className="text-2xl font-black">New team</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="grid size-9 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-white text-[#0e0f0c] transition hover:bg-[#e2f6d5]"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-4 p-5">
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

            <div className="flex justify-end gap-2 border-t border-[rgba(14,15,12,0.10)] bg-[#f6f8f3] px-5 py-4">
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
    </div>
  )
}
