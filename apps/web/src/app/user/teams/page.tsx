'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonList } from '@/components/layout/page-loading-skeleton'
import { CreateTeamDialog } from '@/components/teams/workspace/create-team-dialog'
import { TeamDataError } from '@/components/teams/workspace/team-workspace-ui'
import { ContentState } from '@/components/layout/content-state'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { fetchUserTeamCohorts, type UserTeamCohortRow } from '@/lib/workspace/user-team-cohorts-client'
import { TeamRowCard } from '@/components/teams/workspace/team-row-card'
import {
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsStatsGrid,
} from '@/components/submissions/submissions-overview'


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
  const [createError, setCreateError] = useState<string | null>(null)

  const openCreate = () => { setCreateError(null); setShowCreateModal(true) }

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
    setCreateError(null)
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
      const message = error instanceof Error ? error.message : 'Failed to create team'
      setCreateError(message)
      toast.error(message)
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
          <Button type="button" onClick={openCreate}>
            <Plus className="size-4" />
            New team
          </Button>
        )}
      >
        {!loadError ? <SubmissionsStatsGrid
          columnsClassName="grid-cols-2"
          items={[
            { label: 'Teams', value: totals.teams },
            { label: 'Managed by you', value: totals.managed },
          ]}
        /> : null}
      </SubmissionsHero>

      {loadError ? <TeamDataError message={cohorts.length ? `${loadError}. Previously loaded teams may be out of date.` : loadError} onRetry={() => void load()} /> : null}

      <section>
        {!loadError && cohorts.length === 0 ? (
          <ContentState kind="empty" level={2} title="No teams yet" description="Create a team for shared submissions, or accept an invitation to join an existing team." action={
            <Button type="button" onClick={openCreate}><Plus className="size-4" />New team</Button>
          } />
        ) : (
          <div className="grid gap-4">
            {cohorts.map((cohort) => (
              <TeamRowCard key={cohort.cohort_id} cohort={cohort} />
            ))}
          </div>
        )}
      </section>

      {showCreateModal ? (
        <CreateTeamDialog
          name={newTeamName}
          description={newTeamDescription}
          busy={creatingTeam}
          error={createError}
          onNameChange={setNewTeamName}
          onDescriptionChange={setNewTeamDescription}
          onSubmit={createTeam}
          onClose={() => { if (!creatingTeam) setShowCreateModal(false) }}
        />
      ) : null}
    </SubmissionsPageShell>
  )
}
