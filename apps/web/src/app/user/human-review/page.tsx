'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { HumanAssignmentForm } from '@/components/evaluation/human-assignment-form'
import { ReviewRequestDetail } from '@/components/evaluation/review-request-detail'
import { ReviewStatusPill as StatusPill } from '@/components/evaluation/review-status-pill'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { ContentState } from '@/components/layout/content-state'
import { PageState } from '@/components/layout/page-state'
import { readReviewRows } from '@/lib/workspace/reviews/read'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { formatVersionName } from '@/lib/versions/version-format'
import { DirectoryToolbar } from '@/components/layout/directory-toolbar'
import { DataList, DataListButtonRow, DataListItem, DataListItems } from '@/components/ui/data-list'
import { SubmissionsEmptyState } from '@/components/submissions/submissions-overview'
import { cn } from '@/lib/utils'

type RequestFilter = 'all' | 'waiting' | 'assigned' | 'done'

interface DeckRow {
  deck_id: string
  version: string
  branch_name?: string | null
  branch_order?: number | null
  status: string
  requested_evaluation_mode?: string | null
  request_notes?: string | null
  requested_at?: string | null
  created_at: string
  file_url?: string | null
  teams: { team_name: string } | { team_name: string }[]
}

interface EvaluatorRow {
  user_id: string
  email?: string | null
  full_name?: string | null
}

interface AssignmentRow {
  assignment_id: string
  deck_id: string
  panel_name?: string | null
  status: string
  evaluator_user_id?: string | null
  assigned_at?: string | null
}

interface PendingRequestRow {
  request_id: string
  deck_id: string
  cohort_id?: string | null
  evaluator_user_id: string
  requested_by_user_id: string
  panel_name?: string | null
  status: string
  requested_at: string
  cohorts?: { name?: string | null } | { name?: string | null }[] | null
  decks?: {
    branch_name?: string | null
    branch_order?: number | null
    status?: string | null
    teams?: { team_name?: string | null } | { team_name?: string | null }[] | null
  } | {
    branch_name?: string | null
    branch_order?: number | null
    status?: string | null
    teams?: { team_name?: string | null } | { team_name?: string | null }[] | null
  }[] | null
}

function teamName(teams: DeckRow['teams']): string {
  return Array.isArray(teams) ? teams[0]?.team_name ?? 'Unknown' : teams?.team_name ?? 'Unknown'
}

function reviewModeLabel(mode?: string | null): string {
  if (mode === 'human') return 'Human'
  if (mode === 'hybrid') return 'AI + Human'
  return 'AI'
}

function versionLabel(deck: Pick<DeckRow, 'branch_name' | 'branch_order'>): string {
  return formatVersionName(deck.branch_name, deck.branch_order)
}

export default function UserHumanReviewPage() {
  const [loading, setLoading] = useState(true)
  const [decks, setDecks] = useState<DeckRow[]>([])
  const [evaluators, setEvaluators] = useState<EvaluatorRow[]>([])
  const [assignments, setAssignments] = useState<AssignmentRow[]>([])
  const [selectedDeckId, setSelectedDeckId] = useState('')
  const [selectedEvaluatorId, setSelectedEvaluatorId] = useState('')
  const [panelName, setPanelName] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [requestFilter, setRequestFilter] = useState<RequestFilter>('all')
  const [panelOpen, setPanelOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [pendingRequests, setPendingRequests] = useState<PendingRequestRow[]>([])
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(null)

  const [deckError, setDeckError] = useState(false)
  const [evaluatorError, setEvaluatorError] = useState(false)
  const [requestError, setRequestError] = useState(false)
  const [assignmentError, setAssignmentError] = useState(false)
  const [assignmentLoading, setAssignmentLoading] = useState(false)
  const [assignmentReadDeckId, setAssignmentReadDeckId] = useState('')
  const mounted = useRef(true)
  const readGeneration = useRef({ deck: 0, evaluator: 0, requests: 0, assignments: 0 })
  const currentDeckId = useRef(selectedDeckId)
  currentDeckId.current = selectedDeckId

  const evaluatorMap = useMemo(
    () => new Map(evaluators.map((e) => [e.user_id, e])),
    [evaluators]
  )

  const selectedDeck = useMemo(
    () => decks.find((d) => d.deck_id === selectedDeckId) ?? null,
    [decks, selectedDeckId]
  )

  const filteredDecks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return decks.filter((d) => {
      const group = d.status === 'completed' ? 'done' : ['assigned', 'evaluating'].includes(d.status) ? 'assigned' : 'waiting'
      const filterMatches = requestFilter === 'all' || requestFilter === group
      const queryMatches = !q || [teamName(d.teams), versionLabel(d), d.status, reviewModeLabel(d.requested_evaluation_mode), d.request_notes ?? '']
        .some((f) => f.toLowerCase().includes(q))
      return filterMatches && queryMatches
    })
  }, [decks, requestFilter, searchTerm])
  const requestTotals = useMemo(() => {
    const done = decks.filter(deck => deck.status === 'completed').length
    const assigned = decks.filter(deck => ['assigned', 'evaluating'].includes(deck.status)).length
    return { all: decks.length, waiting: decks.length - done - assigned, assigned, done }
  }, [decks])

  const load = async () => {
    const generation = { deck: ++readGeneration.current.deck, evaluator: ++readGeneration.current.evaluator, requests: ++readGeneration.current.requests }
    setLoading(true)
    const [deckResult, evaluatorResult, requestResult] = await Promise.allSettled([
      readReviewRows<DeckRow>('/api/decks', true),
      readReviewRows<EvaluatorRow>('/api/admin/evaluators'),
      readReviewRows<PendingRequestRow>('/api/human-assignment-requests?status=pending'),
    ])
    if (!mounted.current) return
    if (generation.deck === readGeneration.current.deck) {
      setDeckError(deckResult.status === 'rejected')
      if (deckResult.status === 'fulfilled') {
        const allDecks = deckResult.value
        const humanDecks = allDecks.filter(d => d.requested_evaluation_mode === 'human' || d.requested_evaluation_mode === 'hybrid')
        const visible = humanDecks.length > 0 ? humanDecks : allDecks
        setDecks(visible)
      }
      setLoading(false)
    }
    if (generation.evaluator === readGeneration.current.evaluator) {
      setEvaluatorError(evaluatorResult.status === 'rejected')
      setEvaluators(evaluatorResult.status === 'fulfilled' ? evaluatorResult.value : [])
    }
    if (generation.requests === readGeneration.current.requests) {
      setRequestError(requestResult.status === 'rejected')
      if (requestResult.status === 'fulfilled') setPendingRequests(requestResult.value)
    }
  }

  const loadAssignments = async (deckId: string) => {
    // A command may finish after the user switches submissions. Its refresh
    // must not replace or leave the currently selected submission loading.
    if (deckId && currentDeckId.current !== deckId) return
    const generation = ++readGeneration.current.assignments
    if (!deckId) { setAssignments([]); setAssignmentLoading(false); setAssignmentError(false); return }
    setAssignmentReadDeckId(deckId)
    setAssignmentLoading(true)
    setAssignmentError(false)
    setAssignments([])
    try {
      const rows = await readReviewRows<AssignmentRow>(`/api/admin/human-assignments?deck_id=${deckId}`)
      if (mounted.current && generation === readGeneration.current.assignments && currentDeckId.current === deckId) setAssignments(rows)
    } catch {
      if (mounted.current && generation === readGeneration.current.assignments && currentDeckId.current === deckId) setAssignmentError(true)
    } finally {
      if (mounted.current && generation === readGeneration.current.assignments && currentDeckId.current === deckId) setAssignmentLoading(false)
    }
  }

  const loadPendingRequests = async () => {
    const generation = ++readGeneration.current.requests
    try {
      const rows = await readReviewRows<PendingRequestRow>('/api/human-assignment-requests?status=pending')
      if (mounted.current && generation === readGeneration.current.requests) { setPendingRequests(rows); setRequestError(false) }
    } catch {
      if (mounted.current && generation === readGeneration.current.requests) setRequestError(true)
    }
  }

  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false } }, [])
  useEffect(() => { void loadAssignments(selectedDeckId) }, [selectedDeckId])

  const handleAssign = async () => {
    if (!selectedDeckId || !selectedEvaluatorId) {
      toast.error('Select both a submission and an evaluator')
      return
    }
    setSubmitting(true)
    try {
      const res = await authFetch('/api/admin/human-assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: selectedDeckId,
          evaluator_user_id: selectedEvaluatorId,
          panel_name: panelName.trim() || null,
        }),
      })
      if (!res.ok) {
        const p = await res.json().catch(() => ({}))
        throw new Error(p.error ?? 'Failed')
      }
      const payload = await res.json().catch(() => ({}))
      toast.success(payload.approval_required ? 'Approval request sent' : 'Evaluator assigned')
      setSelectedEvaluatorId('')
      setPanelName('')
      setPanelOpen(false)
      await loadAssignments(selectedDeckId)
      await loadPendingRequests()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to assign')
    } finally {
      setSubmitting(false)
    }
  }

  const decideRequest = async (requestId: string, action: 'approve' | 'reject') => {
    setDecidingRequestId(requestId)
    try {
      const res = await authFetch(`/api/human-assignment-requests/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to update request')
      }
      toast.success(action === 'approve' ? 'Request approved' : 'Request rejected')
      await loadPendingRequests()
      await loadAssignments(selectedDeckId)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update request')
    } finally {
      setDecidingRequestId(null)
    }
  }

  if (loading) return <PageLoader label="Loading assignments" />

  if (deckError) return <PageState kind="error" title="Review submissions unavailable" description="Submission data could not be loaded. This is not an empty queue." action={<Button variant="outline" onClick={() => void load()}>Retry review data</Button>} />

  if (selectedDeck) {
    const selectedIndex = Math.max(0, decks.findIndex((deck) => deck.deck_id === selectedDeckId))
    const selectRelative = (offset: number) => {
      if (decks.length < 2) return
      const nextIndex = (selectedIndex + offset + decks.length) % decks.length
      setSelectedDeckId(decks[nextIndex].deck_id)
    }
    const selectedApprovals = pendingRequests.filter((request) => request.deck_id === selectedDeckId)
    return (
      <ReviewRequestDetail
        title={teamName(selectedDeck.teams)}
        status={selectedDeck.status}
        version={versionLabel(selectedDeck)}
        mode={reviewModeLabel(selectedDeck.requested_evaluation_mode)}
        requestedLabel={selectedDeck.requested_at ? `Requested ${new Date(selectedDeck.requested_at).toLocaleDateString()}` : undefined}
        notes={selectedDeck.request_notes}
        fileUrl={selectedDeck.file_url}
        position={selectedIndex + 1}
        total={decks.length}
        assignments={assignments.map((assignment) => {
          const evaluator = assignment.evaluator_user_id ? evaluatorMap.get(assignment.evaluator_user_id) : null
          return {
            id: assignment.assignment_id,
            name: evaluator?.full_name || evaluator?.email || 'Evaluator',
            email: evaluator?.full_name ? evaluator.email || undefined : undefined,
            panel: assignment.panel_name || 'Human panel',
            assignedAt: assignment.assigned_at ? new Date(assignment.assigned_at).toLocaleDateString() : '—',
            status: assignment.status,
          }
        })}
        approvals={selectedApprovals.map((request) => {
          const evaluator = evaluatorMap.get(request.evaluator_user_id)
          return {
            id: request.request_id,
            name: evaluator?.full_name || evaluator?.email || 'Evaluator',
            email: evaluator?.full_name ? evaluator.email || undefined : undefined,
            requestedAt: new Date(request.requested_at).toLocaleDateString(),
          }
        })}
        approvalUnavailable={requestError}
        evaluatorUnavailable={evaluatorError}
        assignmentState={assignmentLoading || assignmentReadDeckId !== selectedDeckId ? 'loading' : assignmentError ? 'unavailable' : 'ready'}
        decidingRequestId={decidingRequestId}
        onBack={() => setSelectedDeckId('')}
        onPrevious={() => selectRelative(-1)}
        onNext={() => selectRelative(1)}
        onAssign={() => setPanelOpen(true)}
        onApprove={(id) => void decideRequest(id, 'approve')}
        onReject={(id) => void decideRequest(id, 'reject')}
        onRetryAssignments={() => void loadAssignments(selectedDeckId)}
        onRetryApprovals={() => void loadPendingRequests()}
        assignmentForm={panelOpen ? (
          <HumanAssignmentForm
            decks={decks.map(deck => ({ value: deck.deck_id, label: `${teamName(deck.teams)} / ${versionLabel(deck)}` }))}
            evaluators={evaluators.map(evaluator => ({ value: evaluator.user_id, label: evaluator.full_name ? `${evaluator.full_name} · ${evaluator.email || ''}` : evaluator.email ?? evaluator.user_id }))}
            deckId={selectedDeckId} evaluatorId={selectedEvaluatorId} panelName={panelName} submitting={submitting}
            submitDisabled={submitting || !selectedDeckId || !selectedEvaluatorId}
            evaluatorHint={evaluatorError ? 'Evaluator list unavailable. Close this form and retry review data.' : 'Evaluators on this team.'}
            onDeckChange={setSelectedDeckId} onEvaluatorChange={setSelectedEvaluatorId} onPanelNameChange={setPanelName}
            onSubmit={handleAssign} onClose={() => setPanelOpen(false)}
          />
        ) : undefined}
      />
    )
  }

  return (
    <PageFrame width="wide">
      <div className="@container min-w-0 space-y-6">
        <PageHeader title="Review requests" variant="plain"
          actions={<Button variant="outline" onClick={() => setPanelOpen(true)} disabled={evaluators.length === 0}><Plus className="size-4" />Assign evaluator</Button>} />
        <DirectoryToolbar
          query={searchTerm}
          onQueryChange={setSearchTerm}
          searchLabel="Search review requests"
          activeFilter={requestFilter}
          onFilterChange={(value) => setRequestFilter(value as RequestFilter)}
          filters={[
            { value: 'all', label: 'All', count: requestTotals.all },
            { value: 'waiting', label: 'Waiting', count: requestTotals.waiting },
            { value: 'assigned', label: 'Assigned', count: requestTotals.assigned },
            { value: 'done', label: 'Done', count: requestTotals.done },
          ]}
        />
        {evaluatorError ? <ContentState kind="unavailable" title="Evaluator list unavailable" description="Assignments can still be inspected, but the evaluator list could not be loaded." action={<Button variant="outline" onClick={() => void load()}>Retry review data</Button>} /> : null}

        <DataList footer={<><span>{filteredDecks.length} of {decks.length}</span><span>Review requests</span></>}>
            <DataListItems label="Review requests">
              {filteredDecks.length === 0 ? (
                <DataListItem><SubmissionsEmptyState title={decks.length === 0 ? 'No review requests' : 'No matching requests'} description={decks.length === 0 ? 'Requests for human evaluation will appear here.' : 'Change the search or filter to see more requests.'} /></DataListItem>
              ) : (
                filteredDecks.map((deck) => {
                  const isSelected = deck.deck_id === selectedDeckId
                  return (
                    <DataListItem key={deck.deck_id}><DataListButtonRow
                      title={teamName(deck.teams)}
                      description={deck.request_notes ?? 'No request notes'}
                      actionLabel="View review request"
                      onClick={() => setSelectedDeckId(deck.deck_id)}
                      selected={isSelected}
                      className={cn(isSelected && 'bg-muted/60')}
                      values={[
                        { label: 'Version', value: versionLabel(deck) },
                        { label: 'Mode', value: reviewModeLabel(deck.requested_evaluation_mode) },
                        { label: 'Status', value: <StatusPill status={deck.status} />, align: 'end' },
                      ]}
                    /></DataListItem>
                  )
                })
              )}
            </DataListItems>
        </DataList>
      </div>

      {panelOpen && (
        <HumanAssignmentForm
          decks={decks.map(deck => ({ value: deck.deck_id, label: `${teamName(deck.teams)} / ${versionLabel(deck)}` }))}
          evaluators={evaluators.map(evaluator => ({ value: evaluator.user_id, label: evaluator.email ?? evaluator.full_name ?? evaluator.user_id }))}
          deckId={selectedDeckId} evaluatorId={selectedEvaluatorId} panelName={panelName} submitting={submitting}
          submitDisabled={submitting || !selectedDeckId || !selectedEvaluatorId}
          evaluatorHint={evaluatorError ? 'Evaluator list unavailable. Close this form and retry review data.' : undefined}
          onDeckChange={setSelectedDeckId} onEvaluatorChange={setSelectedEvaluatorId} onPanelNameChange={setPanelName}
          onSubmit={handleAssign} onClose={() => setPanelOpen(false)}
        />
      )}
    </PageFrame>
  )
}
