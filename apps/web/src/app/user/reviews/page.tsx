'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/layout/auth-provider'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { PageState } from '@/components/layout/page-state'
import { Button } from '@/components/ui/button'
import { DataList, DataListItem, DataListItems } from '@/components/ui/data-list'
import { DirectoryToolbar } from '@/components/layout/directory-toolbar'
import { authFetch } from '@/lib/api-client'
import { ReviewQueueCard } from '@/components/evaluation/review-workspace'
import { filterPersonalReviews, personalReviewDeck, personalReviewTeamName, summarizePersonalReviews, type PersonalReviewFilter } from '@/lib/workspace/reviews/personal-review-model'
import {
  SubmissionsEmptyState,
  SubmissionsHero,
  SubmissionsPageShell,
} from '@/components/submissions/submissions-overview'

type EvaluatorAssignment = {
  assignment_id: string
  deck_id: string
  panel_name?: string | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
  assigned_at?: string
  decks:
    | {
        deck_id: string
        version: 'before' | 'after'
        status: string
        file_url?: string
        requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
        teams: { team_name: string } | { team_name: string }[]
      }
    | {
        deck_id: string
        version: 'before' | 'after'
        status: string
        file_url?: string
        requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
        teams: { team_name: string } | { team_name: string }[]
      }[]
}

function formatStatusLabel(status: EvaluatorAssignment['status']) {
  return status.replace('_', ' ')
}

export default function EvaluatorPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [assignments, setAssignments] = useState<EvaluatorAssignment[]>([])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PersonalReviewFilter>('todo')

  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadIndex, setReloadIndex] = useState(0)

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }

    let cancelled = false
    const load = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const response = await authFetch('/api/user/review-assignments')
        if (!response.ok) throw new Error('Failed to load assignments')
        const payload = await response.json()
        if (!Array.isArray(payload.data)) throw new Error('Invalid assignment response')
        if (!cancelled) setAssignments(payload.data)
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Failed to load assignments')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [authLoading, router, user, reloadIndex])

  const stats = useMemo(() => summarizePersonalReviews(assignments), [assignments])
  const filteredAssignments = useMemo(() => filterPersonalReviews(assignments, query, filter), [assignments, query, filter])

  if (authLoading) {
    return <PageLoader label="Opening review queue" />
  }

  if (!user) {
    return null
  }

  if (loading) {
    return (
      <PageLoadingSkeleton
        label="Loading review queue"
        maxWidthClassName="max-w-[1440px]"
        statCount={3}
        actionCount={0}
      >
        <SkeletonPanel rows={4} />
      </PageLoadingSkeleton>
    )
  }

  if (loadError) return <PageState kind="error" title="Review queue unavailable" description="Your assignments could not be loaded. This does not mean your queue is empty." action={<Button variant="outline" onClick={() => setReloadIndex(value => value + 1)}>Retry loading queue</Button>} />

  return (
    <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
      <SubmissionsHero
        title="My reviews"
        variant="plain"
      />
      <DirectoryToolbar
        query={query}
        onQueryChange={setQuery}
        searchLabel="Search assigned reviews"
        activeFilter={filter}
        onFilterChange={(value) => setFilter(value as PersonalReviewFilter)}
        filters={[
          { value: 'todo', label: 'To do', count: stats.todo },
          { value: 'submitted', label: 'Submitted', count: stats.submitted },
        ]}
      />
      <h2 className="sr-only">Assigned reviews</h2>
      <DataList viewportFill footer={assignments.length ? <span>{filteredAssignments.length} of {assignments.length}</span> : undefined}>
        {assignments.length === 0 ? (
          <SubmissionsEmptyState
            title="No assignments yet"
            description="New review work will appear here once material is assigned to your panel."
          />
        ) : filteredAssignments.length === 0 ? (
          <SubmissionsEmptyState title="No matching reviews" description="Try another search or review status." />
        ) : (
          <DataListItems label="Assigned reviews">
            {filteredAssignments.map((assignment) => {
              const deck = personalReviewDeck(assignment)
              return (
                <DataListItem key={assignment.assignment_id}><ReviewQueueCard
                  href={`/user/reviews/${assignment.assignment_id}`}
                  title={personalReviewTeamName(assignment)}
                  subtitle={`${deck?.version || 'submission'} • ${assignment.panel_name || 'Human panel'}`}
                  statusLabel={formatStatusLabel(assignment.status)}
                  secondaryStatusLabel={deck?.status || 'Unknown'}
                  metricLabel={deck?.requested_evaluation_mode || 'human'}
                  fileUrl={deck?.file_url || undefined}
                  actionLabel={assignment.status === 'completed' ? 'View review' : 'Start review'}
                /></DataListItem>
              )
            })}
          </DataListItems>
        )}
      </DataList>
    </SubmissionsPageShell>
  )
}
