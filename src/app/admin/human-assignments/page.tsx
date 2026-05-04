'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { toast } from 'sonner'

type DeckRow = {
  deck_id: string
  version: 'before' | 'after'
  status: string
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
  created_at: string
  teams: { team_name: string } | { team_name: string }[]
}

type EvaluatorRow = {
  user_id: string
  email?: string | null
  full_name?: string | null
  organization?: string | null
  expertise?: string | null
}

type HumanAssignmentRow = {
  assignment_id: string
  deck_id: string
  panel_name?: string | null
  status: string
  evaluator_user_id?: string | null
  assigned_at?: string | null
}

function teamName(teams: DeckRow['teams']): string {
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown Team'
  return teams?.team_name || 'Unknown Team'
}

export default function HumanAssignmentsAdminPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const [loading, setLoading] = useState(true)
  const [decks, setDecks] = useState<DeckRow[]>([])
  const [showingAllDecksFallback, setShowingAllDecksFallback] = useState(false)
  const [evaluators, setEvaluators] = useState<EvaluatorRow[]>([])
  const [assignments, setAssignments] = useState<HumanAssignmentRow[]>([])

  const [selectedDeckId, setSelectedDeckId] = useState('')
  const [selectedEvaluatorId, setSelectedEvaluatorId] = useState('')
  const [panelName, setPanelName] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const evaluatorMap = useMemo(
    () => new Map(evaluators.map((item) => [item.user_id, item])),
    [evaluators]
  )

  const selectedDeck = useMemo(
    () => decks.find((deck) => deck.deck_id === selectedDeckId) || null,
    [decks, selectedDeckId]
  )

  const loadDecksAndEvaluators = async () => {
    setLoading(true)
    try {
      const [decksResponse, evaluatorsResponse] = await Promise.all([
        authFetch('/api/decks'),
        authFetch('/api/admin/evaluators'),
      ])

      if (!decksResponse.ok) throw new Error('Failed to load decks')
      if (!evaluatorsResponse.ok) throw new Error('Failed to load evaluators')

      const decksPayload = await decksResponse.json()
      const evaluatorsPayload = await evaluatorsResponse.json()
      const fetchedDecks: DeckRow[] = decksPayload || []
      const humanModeDecks = fetchedDecks.filter(
        (deck) => deck.requested_evaluation_mode === 'human' || deck.requested_evaluation_mode === 'hybrid'
      )
      const visibleDecks = humanModeDecks.length > 0 ? humanModeDecks : fetchedDecks

      setDecks(visibleDecks)
      setShowingAllDecksFallback(humanModeDecks.length === 0 && fetchedDecks.length > 0)
      setEvaluators(evaluatorsPayload.data || [])

      setSelectedDeckId((prev) => {
        if (visibleDecks.length === 0) return ''
        if (prev && visibleDecks.some((deck) => deck.deck_id === prev)) return prev
        return visibleDecks[0].deck_id
      })
    } catch (error) {
      console.error(error)
      toast.error('Failed to load assignment data')
    } finally {
      setLoading(false)
    }
  }

  const loadAssignments = async (deckId: string) => {
    if (!deckId) {
      setAssignments([])
      return
    }

    try {
      const response = await authFetch(`/api/admin/human-assignments?deck_id=${deckId}`)
      if (!response.ok) throw new Error('Failed to load human assignments')
      const payload = await response.json()
      setAssignments(payload.data || [])
    } catch (error) {
      console.error(error)
      setAssignments([])
      toast.error('Failed to load current assignments')
    }
  }

  useEffect(() => {
    if (!authorized) return
    loadDecksAndEvaluators()
  }, [authorized])

  useEffect(() => {
    if (!authorized || !selectedDeckId) return
    loadAssignments(selectedDeckId)
  }, [authorized, selectedDeckId])

  const handleAssign = async () => {
    if (!selectedDeckId || !selectedEvaluatorId) {
      toast.error('Please select both deck and evaluator')
      return
    }

    setSubmitting(true)
    try {
      const response = await authFetch('/api/admin/human-assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: selectedDeckId,
          evaluator_user_id: selectedEvaluatorId,
          panel_name: panelName.trim() || null,
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to assign evaluator')
      }

      toast.success('Evaluator assigned')
      setSelectedEvaluatorId('')
      setPanelName('')
      await loadAssignments(selectedDeckId)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to assign evaluator'
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading assignment center...</div>
  }

  return (
    <div className="trieval-page">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div>
          <p className="trieval-pill">Admin Panel</p>
          <h1 className="trieval-display mt-4 text-5xl sm:text-6xl">Human evaluator assignment</h1>
          <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
            Assign evaluator accounts to entrepreneur decks requested for human/hybrid review.
          </p>
          {showingAllDecksFallback ? (
            <p className="text-xs text-amber-700 mt-2">
              No `human/hybrid` requests found, so showing all decks.
            </p>
          ) : null}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Create Assignment</CardTitle>
            <CardDescription>Select a deck and assign an evaluator.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Deck</Label>
              {decks.length > 0 ? (
                <Select value={selectedDeckId} onValueChange={setSelectedDeckId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select deck" />
                  </SelectTrigger>
                  <SelectContent>
                    {decks.map((deck) => (
                      <SelectItem key={deck.deck_id} value={deck.deck_id}>
                        {teamName(deck.teams)} • {deck.version} • {deck.requested_evaluation_mode || 'ai'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
                  No decks available. Upload a deck first.
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label>Evaluator</Label>
              <Select value={selectedEvaluatorId} onValueChange={setSelectedEvaluatorId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select evaluator" />
                </SelectTrigger>
                <SelectContent>
                  {evaluators.map((evaluator) => (
                    <SelectItem key={evaluator.user_id} value={evaluator.user_id}>
                      {evaluator.email || evaluator.full_name || evaluator.user_id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="panelName">Panel Name (optional)</Label>
              <Input
                id="panelName"
                value={panelName}
                onChange={(event) => setPanelName(event.target.value)}
                placeholder="Example: Human Panel 1"
              />
            </div>

            <Button
              onClick={handleAssign}
              disabled={submitting || !selectedDeckId || !selectedEvaluatorId || decks.length === 0}
            >
              {submitting ? 'Assigning...' : 'Assign Evaluator'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Current Human Assignments</CardTitle>
            <CardDescription>
              {selectedDeck
                ? `${teamName(selectedDeck.teams)} (${selectedDeck.version})`
                : 'Select a deck to view assignments'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {assignments.map((assignment) => {
              const evaluator = assignment.evaluator_user_id
                ? evaluatorMap.get(assignment.evaluator_user_id)
                : null
              return (
                <div
                  key={assignment.assignment_id}
                  className="flex items-center justify-between rounded-[20px] border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] px-4 py-3"
                >
                  <div>
                    <div className="font-medium text-sm">
                      {evaluator?.email || evaluator?.full_name || assignment.evaluator_user_id || 'Evaluator'}
                    </div>
                    <div className="text-xs font-semibold text-[#454745]">
                      {assignment.panel_name || 'No panel name'} • {assignment.assigned_at ? new Date(assignment.assigned_at).toLocaleString() : 'No date'}
                    </div>
                  </div>
                  <Badge variant="outline">{assignment.status}</Badge>
                </div>
              )
            })}

            {assignments.length === 0 && (
              <div className="text-sm text-gray-600">No human assignments for this deck yet.</div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
