'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonList } from '@/components/layout/page-loading-skeleton'
import { CreateTeamDialog } from '@/components/teams/workspace/create-team-dialog'
import { TeamDataError } from '@/components/teams/workspace/team-workspace-ui'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { fetchUserTeamCohorts, type UserTeamCohortRow } from '@/lib/workspace/user-team-cohorts-client'
import { TeamRowCard } from '@/components/teams/workspace/team-row-card'
import { SubmissionsEmptyState, SubmissionsHero, SubmissionsPageShell } from '@/components/submissions/submissions-overview'
import { DirectoryToolbar } from '@/components/layout/directory-toolbar'
import { DataList, DataListItem, DataListItems } from '@/components/ui/data-list'
import { filterTeamDirectory, summarizeTeamDirectory, type TeamDirectoryFilter } from '@/lib/workspace/teams/team-directory-model'
import { isPlatformNavigationActor } from '@/lib/workspace/navigation/model'


export default function UserTeamsPage() {
  const router = useRouter()
  const { loading: authLoading, user, profile } = useAuth()
  const [cohorts, setCohorts] = useState<UserTeamCohortRow[]>([])
  const [loading, setLoading] = useState(true)
  const [newTeamName, setNewTeamName] = useState('')
  const [newTeamDescription, setNewTeamDescription] = useState('')
  const [creatingTeam, setCreatingTeam] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<TeamDirectoryFilter>('all')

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

  const totals = useMemo(() => summarizeTeamDirectory(cohorts), [cohorts])
  const visibleTeams = useMemo(() => filterTeamDirectory(cohorts, query, filter), [cohorts, filter, query])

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
    <SubmissionsPageShell maxWidthClassName="max-w-[90rem]">
      <SubmissionsHero
        title="Teams"
        variant="plain"
        actions={(
          <>
            {isPlatformNavigationActor(profile) ? <Button asChild variant="outline"><Link href="/admin/teams">Admin view</Link></Button> : null}
            <Button type="button" onClick={openCreate}>
              <Plus className="size-4" />
              New team
            </Button>
          </>
        )}
      />

      {loadError ? <TeamDataError message={cohorts.length ? `${loadError}. Previously loaded teams may be out of date.` : loadError} onRetry={() => void load()} /> : null}

      <DirectoryToolbar
        query={query}
        onQueryChange={setQuery}
        searchLabel="Search teams"
        activeFilter={filter}
        onFilterChange={(value) => setFilter(value as TeamDirectoryFilter)}
        filters={[
          { value: 'all', label: 'All', count: totals.all },
          { value: 'manager', label: 'Manager', count: totals.manager },
          { value: 'member', label: 'Team member', count: totals.member },
        ]}
      />

      <DataList viewportFill footer={<><span>{visibleTeams.length} of {cohorts.length}</span><span>{filter === 'all' ? 'All teams' : filter === 'manager' ? 'Managed by you' : 'Memberships'}</span></>}>
        {!loadError && cohorts.length === 0 ? (
          <SubmissionsEmptyState title="No teams yet" description="Create a team for shared submissions, or accept an invitation to join an existing team." action={
            <Button type="button" onClick={openCreate}><Plus className="size-4" />New team</Button>
          } />
        ) : visibleTeams.length === 0 ? (
          <SubmissionsEmptyState title="No matching teams" description="Change the search or filter to see more teams." />
        ) : (
          <DataListItems label="Teams">
            {visibleTeams.map((cohort) => (
              <DataListItem key={cohort.cohort_id}><TeamRowCard cohort={cohort} /></DataListItem>
            ))}
          </DataListItems>
        )}
      </DataList>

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
