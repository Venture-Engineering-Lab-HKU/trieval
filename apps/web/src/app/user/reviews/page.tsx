'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/layout/auth-provider'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { PageState } from '@/components/layout/page-state'
import { Button } from '@/components/ui/button'
import { authFetch } from '@/lib/api-client'
import { ReviewQueueCard } from '@/components/evaluation/review-workspace'
import {
  SubmissionsEmptyState,
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsSection,
  SubmissionsStatsGrid,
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

function teamName(teams: { team_name: string } | { team_name: string }[] | undefined): string {
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown team'
  return teams?.team_name || 'Unknown team'
}

function asDeck(item: EvaluatorAssignment['decks']) {
  return Array.isArray(item) ? item[0] : item
}

function formatStatusLabel(status: EvaluatorAssignment['status']) {
  return status.replace('_', ' ')
}

export default function EvaluatorPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [assignments, setAssignments] = useState<EvaluatorAssignment[]>([])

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

  const stats = useMemo(() => {
    const pending = assignments.filter((assignment) => assignment.status === 'pending').length
    const active = assignments.filter((assignment) => assignment.status === 'evaluating').length
    const completed = assignments.filter((assignment) => assignment.status === 'completed').length

    return [
      { label: 'Open queue', value: pending + active },
      { label: 'In progress', value: active },
      { label: 'Completed', value: completed, tone: 'success' as const },
    ]
  }, [assignments])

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
        eyebrow="Human review"
        title="Review queue"
        description="Review assigned materials and submit consistent rubric-backed evaluations."
      >
        <SubmissionsStatsGrid items={stats} />
      </SubmissionsHero>

      <SubmissionsSection
        title="Assigned reviews"
        description="Your human-evaluation queue stays in one place so new, active, and completed reviews follow the same pattern."
      >
        {assignments.length === 0 ? (
          <SubmissionsEmptyState
            title="No assignments yet"
            description="New review work will appear here once material is assigned to your panel."
          />
        ) : (
          <div className="space-y-3">
            {assignments.map((assignment) => {
              const deck = asDeck(assignment.decks)
              return (
                <ReviewQueueCard
                  key={assignment.assignment_id}
                  href={`/user/reviews/${assignment.assignment_id}`}
                  title={teamName(deck?.teams)}
                  subtitle={`${deck?.version || 'submission'} • ${assignment.panel_name || 'Human panel'}`}
                  statusLabel={formatStatusLabel(assignment.status)}
                  secondaryStatusLabel={deck?.status || 'Unknown'}
                  metricLabel={deck?.requested_evaluation_mode || 'human'}
                  fileUrl={deck?.file_url}
                  actionLabel={assignment.status === 'completed' ? 'View review' : 'Start review'}
                />
              )
            })}
          </div>
        )}
      </SubmissionsSection>
    </SubmissionsPageShell>
  )
}
