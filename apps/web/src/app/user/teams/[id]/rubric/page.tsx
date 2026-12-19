'use client'

import { useCallback, useEffect, useState } from 'react'
import { Play } from 'lucide-react'
import { ContentState } from '@/components/layout/content-state'
import { Button } from '@/components/ui/button'
import { RubricContext, RubricSummary, RubricTable } from '@/components/teams/workspace/team-rubric'
import { authFetch } from '@/lib/api-client'
import type { RubricBoard } from '@/lib/workspace/blind-rubric/contracts'
import {
  EmptyState,
  Panel,
  TeamDataError,
  TeamDetailShell,
  TeamManagerOnly,
  TeamNotFound,
  TeamPageSkeleton,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { error?: string } | null
  return body?.error || fallback
}

export default function TeamRubricPage() {
  const { cohort, cohortLoading, cohortError, loadCohort } = useTeamWorkspace()
  const [board, setBoard] = useState<RubricBoard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const cohortId = cohort?.cohort_id

  const load = useCallback(async () => {
    if (!cohortId) return
    setError(null)
    const response = await authFetch(`/api/cohorts/${cohortId}/rubric`, { cache: 'no-store' })
    if (!response.ok) return setError(await readError(response, 'Failed to load the rubric scores'))
    setBoard(((await response.json()) as { rubric: RubricBoard }).rubric)
  }, [cohortId])

  useEffect(() => {
    if (cohort?.can_manage) void load()
  }, [cohort?.can_manage, load])

  // Returns an error message, or null once saved.
  const saveContext = async (context: string | null) => {
    if (!cohortId) return 'No team loaded'
    const response = await authFetch(`/api/cohorts/${cohortId}/rubric`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ context }) })
    if (!response.ok) return readError(response, 'Could not save the context')
    await load()
    return null
  }

  // Scores a few decks per request until none is left; the table refreshes after each.
  const run = async () => {
    if (!cohortId) return
    setRunning(true)
    setError(null)
    try {
      for (let round = 0; round < 200; round += 1) {
        const response = await authFetch(`/api/cohorts/${cohortId}/rubric`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        if (!response.ok) throw new Error(await readError(response, 'Rubric scoring failed'))
        const result = await response.json() as { scored: Array<{ error?: string }>; remaining: number }
        await load()
        setProgress(`${result.remaining} decks left`)
        if (!result.remaining || !result.scored.length || result.scored.every((row) => row.error)) break
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Rubric scoring failed')
    } finally {
      setRunning(false)
      setProgress(null)
    }
  }

  if (cohortLoading) return <TeamPageSkeleton label="Loading rubric" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />
  if (!cohort.can_manage) return <TeamManagerOnly cohort={cohort} />

  return (
    <TeamDetailShell
      cohort={cohort}
      active="rubric"
      actions={(
        <Button type="button" size="sm" disabled={running || !board || !board.remaining} onClick={() => void run()}>
          <Play className="size-4" />{running ? progress ?? 'Scoring…' : board?.remaining ? `Score ${board.remaining} decks` : 'All decks scored'}
        </Button>
      )}
    >
      {!board && !error ? <ContentState kind="loading" description="Loading rubric scores…" /> : null}
      {error ? <TeamDataError message={error} onRetry={() => void load()} /> : null}
      {board ? (
        <>
          <Panel title={board.name} description={`${board.model} · names hidden · ${board.runsPerDeck} calls per deck · ${board.version}`}>
            <RubricContext board={board} onSave={saveContext} />
            <RubricSummary board={board} />
          </Panel>
          <Panel title="Scores" description="AI: mean of all calls, 1–5. Human scores on their own scale.">
            {board.rows.length ? <RubricTable board={board} /> : <EmptyState message="No decks in this team yet." />}
          </Panel>
        </>
      ) : null}
    </TeamDetailShell>
  )
}
