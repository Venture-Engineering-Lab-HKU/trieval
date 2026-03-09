'use client'

import { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { supabase } from '@/lib/supabase'
import { sortJudgesById } from '@/lib/judge-utils'
import type { Deck, Judge } from '@/lib/types'
import { useRequireRole } from '@/hooks/use-require-role'

interface DeckWithTeam extends Deck {
  teams: { team_name: string }
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
}

const PANEL_NAMES = ['Panel 1', 'Panel 2', 'Panel 3'] as const
const TARGET_TOTAL_EVALUATIONS = 3

type AssignmentSummaryRow = {
  assignment_id: string
  assignment_type?: 'ai' | 'human' | null
  judge_id?: string | null
  panel_name?: string | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
}

export default function AssignPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['admin'])
  const [deck, setDeck] = useState<DeckWithTeam | null>(null)
  const [judges, setJudges] = useState<Judge[]>([])
  const [selectedJudges, setSelectedJudges] = useState<string[]>([])
  const [requiredAiCount, setRequiredAiCount] = useState(TARGET_TOTAL_EVALUATIONS)
  const [existingAiCount, setExistingAiCount] = useState(0)
  const [existingHumanCount, setExistingHumanCount] = useState(0)
  const [availablePanels, setAvailablePanels] = useState<string[]>([...PANEL_NAMES])
  const [assigning, setAssigning] = useState(false)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    if (!authorized) return
    fetchDeckAndJudges()
  }, [authorized, resolvedParams.id]) // fetchDeckAndJudges is stable so we don't need to include it

  const fetchDeckAndJudges = async () => {
    try {
      // Fetch deck details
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

      if (deckError || !deckData) {
        throw new Error('Deck not found')
      }

      setDeck(deckData as DeckWithTeam)

      const { data: existingAssignments, error: assignmentsError } = await supabase
        .from('assignments')
        .select('assignment_id, assignment_type, judge_id, panel_name, status')
        .eq('deck_id', resolvedParams.id)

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
        aiAssignments.map((assignment) => assignment.panel_name).filter((name): name is string => Boolean(name))
      )
      const remainingPanels = PANEL_NAMES.filter((panel) => !usedPanels.has(panel))

      setExistingAiCount(aiAssignments.length)
      setExistingHumanCount(humanAssignments.length)
      setAvailablePanels(remainingPanels)
      setRequiredAiCount(
        Math.max(
          0,
          TARGET_TOTAL_EVALUATIONS - aiAssignments.length - humanAssignments.length
        )
      )
      setSelectedJudges([])

      // Fetch available judges
      const { data: judgesData, error: judgesError } = await supabase
        .from('judges')
        .select('*')
        .order('current_workload', { ascending: true })

      if (judgesError) {
        throw new Error('Failed to fetch judges')
      }

      // Filter out judges who already evaluated this team's other version
      const { data: conflictingAssignments } = await supabase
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

      const conflictingJudges = conflictingAssignments?.map(a => a.judge_id) || []
      const availableJudges = judgesData.filter(
        (judge) =>
          !conflictingJudges.includes(judge.judge_id) &&
          !existingAiJudgeIds.includes(judge.judge_id)
      )

      setJudges(sortJudgesById(availableJudges))
    } catch (error) {
      console.error('Error fetching data:', error)
      alert('Failed to load deck information')
    } finally {
      setLoading(false)
    }
  }

  const autoAssignJudges = () => {
    if (requiredAiCount === 0) {
      setSelectedJudges([])
      return
    }

    // Select required judges with lowest workload
    const sortedJudges = [...judges].sort((a, b) => a.current_workload - b.current_workload)
    const selected = sortedJudges.slice(0, requiredAiCount).map(j => j.judge_id)
    setSelectedJudges(selected)
  }

  const handleJudgeToggle = (judgeId: string) => {
    if (requiredAiCount === 0) return

    setSelectedJudges(prev =>
      prev.includes(judgeId)
        ? prev.filter(id => id !== judgeId)
        : prev.length < requiredAiCount
          ? [...prev, judgeId]
          : prev
    )
  }

  const handleAssign = async () => {
    if (requiredAiCount === 0) {
      router.push(`/decks/${resolvedParams.id}/results?auto_generate=1`)
      return
    }

    if (selectedJudges.length !== requiredAiCount) {
      alert(`Please select exactly ${requiredAiCount} AI judge(s)`)
      return
    }

    setAssigning(true)

    try {
      // Create assignments
      const assignments = selectedJudges.map((judgeId, index) => ({
        deck_id: resolvedParams.id,
        judge_id: judgeId,
        panel_name: availablePanels[index] || `Panel ${existingAiCount + index + 1}`,
        status: 'pending'
      }))

      const { error: assignError } = await supabase
        .from('assignments')
        .insert(assignments)

      if (assignError) {
        throw new Error(assignError.message || 'Failed to create assignments')
      }

      // Update judge workloads without relying on DB RPC functions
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

      // Update deck status
      await supabase
        .from('decks')
        .update({ status: 'assigned' })
        .eq('deck_id', resolvedParams.id)

      // Redirect to results and auto-trigger AI generation there.
      router.push(`/decks/${resolvedParams.id}/results?auto_generate=1`)

    } catch (error) {
      console.error('Assignment error:', error)
      const message = error instanceof Error ? error.message : 'Failed to assign judges. Please try again.'
      alert(message)
    } finally {
      setAssigning(false)
    }
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading...</div>
  }

  if (!deck) {
    return <div className="container mx-auto py-8">Deck not found</div>
  }

  return (
    <div className="container mx-auto py-8 max-w-4xl">
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Assign Judges</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <p><strong>Team:</strong> {deck.teams.team_name}</p>
            <p><strong>Version:</strong> <Badge>{deck.version}</Badge></p>
            <p><strong>Requested Mode:</strong> <Badge variant="outline">{deck.requested_evaluation_mode || 'ai'}</Badge></p>
            <p><strong>Status:</strong> <Badge variant="outline">{deck.status}</Badge></p>
            <p><strong>Existing Human Evaluators:</strong> {existingHumanCount}</p>
            <p><strong>Existing AI Judges:</strong> {existingAiCount}</p>
            <p><strong>AI Judges Required Now:</strong> {requiredAiCount}</p>
          </div>
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle>Select Judges ({requiredAiCount} required)</CardTitle>
            <Button onClick={autoAssignJudges} variant="outline">
              Auto-Assign {requiredAiCount}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {requiredAiCount === 0 && (
            <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              No additional AI judges required. Continue to results to generate pending AI assignments.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {judges.map(judge => (
              <div
                key={judge.judge_id}
                className={`p-4 border rounded-lg cursor-pointer transition-colors ${
                  selectedJudges.includes(judge.judge_id)
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
                onClick={() => handleJudgeToggle(judge.judge_id)}
              >
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h3 className="font-medium">{judge.name}</h3>
                    <Badge variant="outline" className="text-xs font-mono mt-1">
                      {judge.judge_id}
                    </Badge>
                  </div>
                  <Badge variant="secondary">{judge.current_workload}</Badge>
                </div>
                <div className="text-sm text-gray-600 space-y-1">
                  <p>Strictness: {judge.traits.strictness}/5</p>
                  <p>Risk Tolerance: {judge.traits.risk_tolerance}/5</p>
                  <p>Focus: {judge.traits.industry_focus.join(', ')}</p>
                </div>
              </div>
            ))}
          </div>

          {selectedJudges.length > 0 && (
            <div className="mt-6">
              <p className="text-sm text-gray-600 mb-2">
                Selected: {selectedJudges.length}/{requiredAiCount} judges
              </p>
              <div className="flex flex-wrap gap-2">
                {selectedJudges.map((judgeId, panelIndex) => {
                  const judge = judges.find(j => j.judge_id === judgeId)
                  return (
                    <Badge key={judgeId} variant="default" className="flex items-center gap-1">
                      <span>{availablePanels[panelIndex] || `Panel ${existingAiCount + panelIndex + 1}`}</span>
                      <span>•</span>
                      <span className="font-mono text-xs">{judgeId}</span>
                      <span>•</span>
                      <span>{judge?.name}</span>
                    </Badge>
                  )
                })}
              </div>
            </div>
          )}

          <div className="mt-6">
            <Button
              onClick={handleAssign}
              disabled={(requiredAiCount > 0 && selectedJudges.length !== requiredAiCount) || assigning}
              className="w-full"
            >
              {assigning ? 'Assigning...' : requiredAiCount > 0 ? 'Assign AI Judges & Generate Evaluations' : 'Go To Results'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
