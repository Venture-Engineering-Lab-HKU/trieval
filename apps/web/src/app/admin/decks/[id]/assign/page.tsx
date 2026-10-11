'use client'

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PageLoader } from '@/components/layout/page-loader'
import { supabase } from '@/lib/supabase'
import { sortJudgesById } from '@/lib/evaluation/judge-utils'
import type { Judge } from '@/lib/types'
import type { AssignmentDeck, AssignmentSummaryRow } from '@/lib/evaluation/admin-assignment-contracts'
import { AssignmentScreen } from '@/components/admin/assignment/assignment-screen'
import { PageState } from '@/components/layout/page-state'
import { useRequireRole } from '@/hooks/use-require-role'

const PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const
const TARGET_TOTAL_EVALUATIONS = 3

export default function AssignPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [deck, setDeck] = useState<AssignmentDeck | null>(null)
  const [judges, setJudges] = useState<Judge[]>([])
  const [selectedJudges, setSelectedJudges] = useState<string[]>([])
  const [requiredAiCount, setRequiredAiCount] = useState(TARGET_TOTAL_EVALUATIONS)
  const [existingAiCount, setExistingAiCount] = useState(0)
  const [existingHumanCount, setExistingHumanCount] = useState(0)
  const [availablePanels, setAvailablePanels] = useState<string[]>([...PANEL_NAMES])
  const [assigning, setAssigning] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const readGeneration = useRef(0)
  const router = useRouter()

  const selectedJudgeRows = useMemo(
    () => selectedJudges
      .map((judgeId) => judges.find((judge) => judge.judge_id === judgeId))
      .filter((judge): judge is Judge => Boolean(judge)),
    [judges, selectedJudges]
  )

  const canAssign = requiredAiCount === 0 || selectedJudges.length === requiredAiCount

  const fetchDeckAndJudges = useCallback(async () => {
    const generation = ++readGeneration.current
    const current = () => generation === readGeneration.current
    setLoading(true)
    setLoadError(null)
    setNotFound(false)

    try {
      const { data: deckData, error: deckError } = await supabase
        .from('decks')
        .select(`
          *,
          teams (
            team_name
          )
        `)
        .eq('deck_id', resolvedParams.id)
        .single()

      if (!current()) return
      if (deckError?.code === 'PGRST116' || (!deckError && !deckData)) {
        setDeck(null)
        setNotFound(true)
        return
      }
      if (deckError) throw new Error('Failed to load submission')
      if (typeof deckData?.teams?.team_name !== 'string') throw new Error('Submission team information unavailable')

      const { data: existingAssignments, error: assignmentsError } = await supabase
        .from('assignments')
        .select('assignment_id, assignment_type, judge_id, panel_name, status')
        .eq('deck_id', resolvedParams.id)

      if (!current()) return
      if (assignmentsError) {
        throw new Error('Failed to fetch existing assignments')
      }

      const activeAssignments = ((existingAssignments || []) as AssignmentSummaryRow[]).filter(
        (assignment) => assignment.status !== 'failed'
      )
      const aiAssignments = activeAssignments.filter(
        (assignment) => (assignment.assignment_type || 'ai') === 'ai'
      )
      const humanAssignments = activeAssignments.filter(
        (assignment) => assignment.assignment_type === 'human'
      )
      const existingAiJudgeIds = aiAssignments
        .map((assignment) => assignment.judge_id)
        .filter((id): id is string => Boolean(id))

      const usedPanels = new Set(
        aiAssignments
          .map((assignment) => assignment.panel_name)
          .filter((name): name is string => Boolean(name))
      )
      const remainingPanels = PANEL_NAMES.filter((panel) => !usedPanels.has(panel))

      const { data: judgesData, error: judgesError } = await supabase
        .from('judges')
        .select('*')
        .order('current_workload', { ascending: true })

      if (!current()) return
      if (judgesError) {
        throw new Error('Failed to fetch judges')
      }

      const { data: conflictingAssignments, error: conflictsError } = await supabase
        .from('assignments')
        .select(`
          judge_id,
          decks!inner (
            team_id,
            version
          )
        `)
        .eq('decks.team_id', deckData.team_id)
        .neq('decks.version', deckData.version)

      if (!current()) return
      if (conflictsError) throw new Error('Failed to check reviewer conflicts')

      const conflictingJudges = conflictingAssignments?.map((assignment) => assignment.judge_id) || []
      const availableJudges = ((judgesData || []) as Judge[]).filter(
        (judge) =>
          !conflictingJudges.includes(judge.judge_id) &&
          !existingAiJudgeIds.includes(judge.judge_id)
      )

      if (!current()) return
      setDeck(deckData as AssignmentDeck)
      setExistingAiCount(aiAssignments.length)
      setExistingHumanCount(humanAssignments.length)
      setAvailablePanels(remainingPanels)
      setRequiredAiCount(Math.max(0, TARGET_TOTAL_EVALUATIONS - aiAssignments.length - humanAssignments.length))
      setSelectedJudges([])
      setJudges(sortJudgesById(availableJudges))
    } catch (error) {
      if (!current()) return
      setLoadError(error instanceof Error ? error.message : 'Failed to load judge setup')
      console.error('Error fetching data:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to load judge setup')
    } finally {
      if (current()) setLoading(false)
    }
  }, [resolvedParams.id])

  useEffect(() => {
    if (!authorized) return
    void fetchDeckAndJudges()
    const reads = readGeneration
    return () => { reads.current++ }
  }, [authorized, fetchDeckAndJudges])

  const autoAssignJudges = () => {
    if (requiredAiCount === 0) {
      setSelectedJudges([])
      toast.message('This version already has enough reviewers')
      return
    }

    if (judges.length < requiredAiCount) {
      toast.error('Not enough available judges for this panel')
      return
    }

    const sortedJudges = [...judges].sort((a, b) => a.current_workload - b.current_workload)
    const selected = sortedJudges.slice(0, requiredAiCount).map((judge) => judge.judge_id)
    setSelectedJudges(selected)
  }

  const handleJudgeToggle = (judgeId: string) => {
    if (requiredAiCount === 0) return

    setSelectedJudges((previous) => {
      if (previous.includes(judgeId)) {
        return previous.filter((id) => id !== judgeId)
      }

      if (previous.length >= requiredAiCount) {
        toast.error(`Choose exactly ${requiredAiCount} judge${requiredAiCount === 1 ? '' : 's'}`)
        return previous
      }

      return [...previous, judgeId]
    })
  }

  const handleAssign = async () => {
    if (requiredAiCount === 0) {
      router.push(`/admin/decks/${resolvedParams.id}/results`)
      return
    }

    if (selectedJudges.length !== requiredAiCount) {
      toast.error(`Choose exactly ${requiredAiCount} judge${requiredAiCount === 1 ? '' : 's'}`)
      return
    }

    setAssigning(true)

    try {
      const assignments = selectedJudges.map((judgeId, index) => ({
        deck_id: resolvedParams.id,
        judge_id: judgeId,
        panel_name: availablePanels[index] || `Panel ${existingAiCount + index + 1}`,
        status: 'pending',
      }))

      const { error: assignError } = await supabase
        .from('assignments')
        .insert(assignments)

      if (assignError) {
        throw new Error(assignError.message || 'Failed to create assignments')
      }

      for (const judgeId of selectedJudges) {
        const selectedJudge = judges.find((judge) => judge.judge_id === judgeId)
        const nextWorkload = (selectedJudge?.current_workload || 0) + 1

        const { error: workloadError } = await supabase
          .from('judges')
          .update({ current_workload: nextWorkload })
          .eq('judge_id', judgeId)

        if (workloadError) {
          console.error(`Failed to update workload for judge ${judgeId}:`, workloadError)
        }
      }

      await supabase
        .from('decks')
        .update({ status: 'assigned' })
        .eq('deck_id', resolvedParams.id)

      toast.success('Judges assigned')
      router.push(`/admin/decks/${resolvedParams.id}/results`)
    } catch (error) {
      console.error('Assignment error:', error)
      const message = error instanceof Error ? error.message : 'Failed to assign judges'
      toast.error(message)
    } finally {
      setAssigning(false)
    }
  }

  if (checking) {
    return <PageLoader label="Checking access" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading judge setup" />
  }

  if (loadError) {
    return <PageState kind="error" title="Judge setup unavailable" description={loadError}
      action={<><Button type="button" variant="outline" onClick={fetchDeckAndJudges}>Retry judge setup</Button>
        <Button type="button" variant="outline" onClick={() => router.push('/admin/submissions')}>Back to submissions</Button></>} />
  }
  if (notFound || !deck) {
    return <PageState kind="empty" title="Submission not found"
      description="The uploaded file may have been removed or you may not have access to assign reviewers."
      action={<Button type="button" variant="outline" onClick={() => router.push('/admin/submissions')}>Back to submissions</Button>} />
  }
  return <AssignmentScreen deck={deck} judges={judges} selectedJudges={selectedJudges}
    selectedJudgeRows={selectedJudgeRows} requiredAiCount={requiredAiCount} existingAiCount={existingAiCount}
    existingHumanCount={existingHumanCount} availablePanels={availablePanels} assigning={assigning} canAssign={canAssign}
    onAutoSelect={autoAssignJudges} onToggleJudge={handleJudgeToggle} onAssign={handleAssign}
    onBack={() => router.push('/admin/submissions')} />
}
