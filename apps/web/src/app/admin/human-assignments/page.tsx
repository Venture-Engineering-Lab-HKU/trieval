'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { toast } from 'sonner'
import { HumanAssignmentScreen } from '@/components/admin/human-review/human-assignment-screen'
import { HumanAssignmentForm } from '@/components/evaluation/human-assignment-form'
import { teamName, formatReviewMode, getVersionLabel } from '@/lib/workspace/reviews/admin-display'
import { readAdminReviewDecks, readAdminEvaluators, readAdminHumanAssignments } from '@/lib/workspace/reviews/admin-read'
import type { DeckRow, EvaluatorRow, HumanAssignmentRow, ReviewReadState } from '@/lib/workspace/reviews/admin-contracts'

export default function HumanAssignmentsAdminPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const [decksState, setDecksState] = useState<ReviewReadState>('loading')
  const [evaluatorsState, setEvaluatorsState] = useState<ReviewReadState>('loading')
  const [assignmentsState, setAssignmentsState] = useState<ReviewReadState>('ready')
  const [assignmentReadDeckId, setAssignmentReadDeckId] = useState('')
  const readGeneration = useRef({ decks: 0, evaluators: 0, assignments: 0 })
  const [decks, setDecks] = useState<DeckRow[]>([])
  const [showingAllDecksFallback, setShowingAllDecksFallback] = useState(false)
  const [evaluators, setEvaluators] = useState<EvaluatorRow[]>([])
  const [assignments, setAssignments] = useState<HumanAssignmentRow[]>([])

  const [selectedDeckId, setSelectedDeckId] = useState('')
  const [selectedEvaluatorId, setSelectedEvaluatorId] = useState('')
  const [panelName, setPanelName] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [assignPanelOpen, setAssignPanelOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const currentDeckId = useRef(selectedDeckId)
  currentDeckId.current = selectedDeckId

  const evaluatorMap = useMemo(
    () => new Map(evaluators.map((item) => [item.user_id, item])),
    [evaluators]
  )

  const selectedDeck = useMemo(
    () => decks.find((deck) => deck.deck_id === selectedDeckId) || null,
    [decks, selectedDeckId]
  )

  const filteredDecks = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    if (!query) return decks

    return decks.filter((deck) => {
      const fields = [
        teamName(deck.teams),
        getVersionLabel(deck),
        deck.status,
        formatReviewMode(deck.requested_evaluation_mode),
        deck.request_notes || '',
      ]
      return fields.some((field) => field.toLowerCase().includes(query))
    })
  }, [decks, searchTerm])

  const loadDecks = useCallback(async () => {
    const generation = ++readGeneration.current.decks
    setDecksState('loading')
    try {
      const fetchedDecks = await readAdminReviewDecks()
      if (generation !== readGeneration.current.decks) return
      const humanModeDecks = fetchedDecks.filter(
        (deck) => deck.requested_evaluation_mode === 'human' || deck.requested_evaluation_mode === 'hybrid'
      )
      const visibleDecks = humanModeDecks.length > 0 ? humanModeDecks : fetchedDecks
      setDecks(visibleDecks)
      setShowingAllDecksFallback(humanModeDecks.length === 0 && fetchedDecks.length > 0)
      setDecksState('ready')
      setSelectedDeckId((prev) => {
        if (visibleDecks.length === 0) return ''
        if (prev && visibleDecks.some((deck) => deck.deck_id === prev)) return prev
        return visibleDecks[0].deck_id
      })
    } catch (error) {
      if (generation !== readGeneration.current.decks) return
      console.error(error)
      setDecksState('unavailable')
      toast.error('Failed to load review decks')
    }
  }, [])

  const loadEvaluators = useCallback(async () => {
    const generation = ++readGeneration.current.evaluators
    setEvaluatorsState('loading')
    try {
      const rows = await readAdminEvaluators()
      if (generation !== readGeneration.current.evaluators) return
      setEvaluators(rows)
      setEvaluatorsState('ready')
    } catch (error) {
      if (generation !== readGeneration.current.evaluators) return
      console.error(error)
      setEvaluatorsState('unavailable')
      toast.error('Failed to load evaluator directory')
    }
  }, [])

  const loadAssignments = useCallback(async (deckId: string) => {
    // An older assignment command must not invalidate the newly selected deck's read.
    if (deckId !== currentDeckId.current) return
    const generation = ++readGeneration.current.assignments
    setAssignmentReadDeckId(deckId)
    if (!deckId) {
      setAssignments([])
      setAssignmentsState('ready')
      return
    }
    setAssignmentsState('loading')
    try {
      const rows = await readAdminHumanAssignments(deckId)
      if (generation !== readGeneration.current.assignments || deckId !== currentDeckId.current) return
      setAssignments(rows)
      setAssignmentsState('ready')
    } catch (error) {
      if (generation !== readGeneration.current.assignments || deckId !== currentDeckId.current) return
      console.error(error)
      setAssignmentsState('unavailable')
      toast.error('Failed to load current assignments')
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    const generations = readGeneration.current
    void loadDecks()
    void loadEvaluators()
    return () => {
      generations.decks++
      generations.evaluators++
    }
  }, [authorized, loadDecks, loadEvaluators])

  useEffect(() => {
    if (!authorized) return
    const generations = readGeneration.current
    void loadAssignments(selectedDeckId)
    return () => { generations.assignments++ }
  }, [authorized, selectedDeckId, loadAssignments])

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

      const payload = await response.json().catch(() => ({}))
      toast.success(payload.approval_required ? 'Approval request sent' : 'Evaluator assigned')
      setSelectedEvaluatorId('')
      setPanelName('')
      setAssignPanelOpen(false)
      await loadAssignments(selectedDeckId)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to assign evaluator'
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  if (checking) return <PageLoader label="Opening human review" />
  if (!authorized) return null

  const currentAssignmentsState = assignmentReadDeckId === selectedDeckId ? assignmentsState : 'loading'
  const currentAssignments = currentAssignmentsState === 'ready' ? assignments : []
  const canAssign = decksState === 'ready' && evaluatorsState === 'ready'
  return <HumanAssignmentScreen
    decks={decks} filteredDecks={filteredDecks} selectedDeck={selectedDeck} selectedDeckId={selectedDeckId}
    evaluators={evaluators} evaluatorMap={evaluatorMap} assignments={currentAssignments}
    decksState={decksState} evaluatorsState={evaluatorsState} assignmentsState={currentAssignmentsState}
    showingAllDecksFallback={showingAllDecksFallback} search={searchTerm} onSearchChange={setSearchTerm}
    onSelectDeck={setSelectedDeckId} onOpenAssignment={() => setAssignPanelOpen(true)}
    onRetryDecks={() => void loadDecks()} onRetryEvaluators={() => void loadEvaluators()}
    onRetryAssignments={() => void loadAssignments(selectedDeckId)}
    assignmentForm={assignPanelOpen ? <HumanAssignmentForm
      decks={decks.map(deck => ({ value: deck.deck_id, label: `${teamName(deck.teams)} / ${getVersionLabel(deck)} / ${formatReviewMode(deck.requested_evaluation_mode)}` }))}
      evaluators={evaluators.map(evaluator => ({ value: evaluator.user_id, label: evaluator.email || evaluator.full_name || evaluator.user_id }))}
      deckId={selectedDeckId} evaluatorId={selectedEvaluatorId} panelName={panelName} submitting={submitting}
      submitDisabled={submitting || !selectedDeckId || !selectedEvaluatorId || decks.length === 0 || !canAssign}
      evaluatorHint={evaluatorsState !== 'ready' ? 'Evaluator directory is not ready. Close this form and retry evaluators.' : undefined}
      deckLabel="Deck" submitLabel="Assign evaluator" busyLabel="Assigning..."
      onDeckChange={setSelectedDeckId} onEvaluatorChange={setSelectedEvaluatorId} onPanelNameChange={setPanelName}
      onSubmit={handleAssign} onClose={() => setAssignPanelOpen(false)}
    /> : null}
  />
}
