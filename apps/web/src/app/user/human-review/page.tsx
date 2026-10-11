'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { HumanAssignmentForm } from '@/components/evaluation/human-assignment-form'
import { ReviewStatusPill as StatusPill } from '@/components/evaluation/review-status-pill'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { ContentState } from '@/components/layout/content-state'
import { PageState } from '@/components/layout/page-state'
import { readReviewRows } from '@/lib/workspace/reviews/read'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { formatVersionName } from '@/lib/versions/version-format'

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

function one<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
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
    if (!q) return decks
    return decks.filter((d) =>
      [teamName(d.teams), versionLabel(d), d.status, reviewModeLabel(d.requested_evaluation_mode), d.request_notes ?? '']
        .some((f) => f.toLowerCase().includes(q))
    )
  }, [decks, searchTerm])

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
        if (visible.length > 0) setSelectedDeckId(visible[0].deck_id)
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

  return (
    <PageFrame width="editor">
      <div className="@container min-w-0 space-y-6">
        <PageHeader title="Human review" eyebrow="Program Lead" description="Manage review assignments and approval requests."
          actions={<Button onClick={() => setPanelOpen(true)} disabled={!selectedDeck || evaluators.length === 0}><Plus className="size-4" />Assign evaluator</Button>}>
          <div className="mt-4 max-w-xl"><Field label="Search review submissions" hint="Search by team, version, status, review mode or request notes.">{control => <Input {...control} placeholder="Search submission, status, notes…" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />}</Field></div>
        </PageHeader>
        {evaluatorError ? <ContentState kind="unavailable" title="Evaluator list unavailable" description="Assignments can still be inspected, but the evaluator list could not be loaded." action={<Button variant="outline" onClick={() => void load()}>Retry review data</Button>} /> : null}

        <div className="grid min-w-0 min-w-0 items-start gap-5 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
          {/* Queue */}
          <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Review queue</h2>
              <Badge variant="outline" className="rounded-full px-3 py-1 font-semibold">
                {decks.length} submissions
              </Badge>
            </div>
            <div className="mt-4 grid min-w-0 min-w-0 gap-3 @xl:grid-cols-2 @5xl:grid-cols-1" role="group" aria-label="Select a review submission">
              {filteredDecks.length === 0 ? (
                <div className="rounded-[var(--radius-panel)] bg-muted/40 p-5 text-sm font-semibold text-muted-foreground">
                  {decks.length === 0 ? 'No review submissions available.' : 'No submissions match the search.'}
                </div>
              ) : (
                filteredDecks.map((deck) => {
                  const isSelected = deck.deck_id === selectedDeckId
                  return (
                    <Button variant="ghost" size="sm"
                      key={deck.deck_id}
                      type="button"
                      onClick={() => setSelectedDeckId(deck.deck_id)}
                      aria-pressed={isSelected}
                      className={["inline-block h-auto min-w-0 whitespace-normal", `w-full min-w-0 rounded-[var(--radius-control)] border p-3.5 text-left transition ${
                        isSelected
                          ? 'border-primary bg-success-surface'
                          : 'border-border bg-muted/40 hover:border-primary hover:bg-accent'
                      }`].join(" ")}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="break-words font-semibold">{teamName(deck.teams)}</div>
                          <div className="mt-1 text-xs font-bold text-muted-foreground">
                            {versionLabel(deck)} / {reviewModeLabel(deck.requested_evaluation_mode)}
                          </div>
                        </div>
                        <StatusPill status={deck.status} />
                      </div>
                      <div className="mt-2 line-clamp-2 text-sm font-semibold text-muted-foreground">
                        {deck.request_notes ?? 'No request notes.'}
                      </div>
                    </Button>
                  )
                })
              )}
            </div>
          </section>

          {/* Detail */}
          <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 sm:p-6">
            {selectedDeck ? (
              <div className="space-y-6">
                {requestError ? <ContentState kind="unavailable" title="Approval requests unavailable" description="Pending requests could not be loaded. Existing requests may still be waiting for a decision." action={<Button variant="outline" onClick={() => void loadPendingRequests()}>Retry approvals</Button>} /> : pendingRequests.length > 0 ? (
                  <section className="rounded-[var(--radius-panel)] border border-border bg-warning/30 p-5">
                    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                      <div>
                        <h3 className="text-lg font-semibold">Pending approvals</h3>
                        <p className="mt-1 text-sm font-semibold text-warning-foreground">
                          Assignment requests waiting for a team owner decision.
                        </p>
                      </div>
                      <Badge variant="outline" className="w-fit rounded-full border-border bg-card px-3 py-1 font-semibold">
                        {pendingRequests.length}
                      </Badge>
                    </div>
                    <div className="mt-4 space-y-3">
                      {pendingRequests.map((request) => {
                        const deck = one(request.decks)
                        const team = one(deck?.teams)
                        const cohort = one(request.cohorts)
                        const ev = evaluatorMap.get(request.evaluator_user_id)
                        return (
                          <div key={request.request_id} className="grid min-w-0 gap-3 rounded-[var(--radius-control)] bg-card p-4 @3xl:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                            <div className="min-w-0">
                              <div className="break-words font-semibold">{team?.team_name ?? cohort?.name ?? 'Team submission'}</div>
                              <div className="mt-1 text-xs font-bold text-muted-foreground">
                                {versionLabel({
                                  branch_name: deck?.branch_name ?? null,
                                  branch_order: deck?.branch_order ?? null,
                                })} / {ev?.email ?? ev?.full_name ?? request.evaluator_user_id}
                              </div>
                            </div>
                            <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                              <Button
                                size="sm"
                                onClick={() => decideRequest(request.request_id, 'approve')}
                                disabled={decidingRequestId === request.request_id}
                                className="rounded-full font-semibold"
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => decideRequest(request.request_id, 'reject')}
                                disabled={decidingRequestId === request.request_id}
                                className="rounded-full font-semibold"
                              >
                                Reject
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </section>
                ) : null}
                <div className="flex flex-col gap-4 @3xl:flex-row @3xl:items-start @3xl:justify-between">
                  <div>
                    <div className="flex flex-wrap gap-2">
                      <StatusPill status={selectedDeck.status} />
                      <Badge variant="outline" className="rounded-full px-3 py-1 font-semibold">{versionLabel(selectedDeck)}</Badge>
                      <Badge variant="secondary" className="rounded-full px-3 py-1 font-semibold">{reviewModeLabel(selectedDeck.requested_evaluation_mode)}</Badge>
                    </div>
                    <h2 className="mt-3 text-xl font-semibold leading-tight sm:mt-4 sm:text-lg">{teamName(selectedDeck.teams)}</h2>
                  </div>
                  <Button onClick={() => setPanelOpen(true)} className="hidden h-11 rounded-full px-5 font-semibold sm:inline-flex">
                    Assign evaluator
                  </Button>
                </div>

                <section className="rounded-[var(--radius-panel)] bg-muted/40 p-5">
                  <h3 className="text-lg font-semibold">Request notes</h3>
                  <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
                    {selectedDeck.request_notes ?? 'No request notes provided.'}
                  </p>
                </section>

                <section className="rounded-[var(--radius-panel)] bg-muted/40 p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">Assignments</h3>
                    <Button variant="outline" size="sm" onClick={() => setPanelOpen(true)} className="hidden rounded-full font-semibold sm:inline-flex">
                      Add evaluator
                    </Button>
                  </div>
                  <div className="mt-4 space-y-2">
                    {assignmentReadDeckId !== selectedDeckId || assignmentLoading ? <ContentState kind="loading" description="Loading human assignments" /> : assignmentError ? <ContentState kind="unavailable" title="Assignments unavailable" description="Assignments could not be loaded for this submission." action={<Button variant="outline" onClick={() => void loadAssignments(selectedDeckId)}>Retry assignments</Button>} /> : assignments.length === 0 ? (
                      <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-card p-5 text-center text-sm font-semibold text-muted-foreground">
                        No human assignments yet.
                      </div>
                    ) : (
                      assignments.map((a) => {
                        const ev = a.evaluator_user_id ? evaluatorMap.get(a.evaluator_user_id) : null
                        return (
                          <div key={a.assignment_id} className="grid min-w-0 gap-3 rounded-[var(--radius-control)] bg-card p-3 @3xl:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                            <div>
                              <div className="font-semibold">{ev?.email ?? ev?.full_name ?? a.evaluator_user_id ?? 'Evaluator'}</div>
                              <div className="mt-0.5 text-xs font-bold text-muted-foreground">
                                {a.panel_name ?? 'No panel'} · {a.assigned_at ? new Date(a.assigned_at).toLocaleDateString() : '—'}
                              </div>
                            </div>
                            <StatusPill status={a.status} />
                          </div>
                        )
                      })
                    )}
                  </div>
                </section>
              </div>
            ) : (
              <div className="grid min-w-0 min-h-[280px] place-items-center rounded-[var(--radius-panel)] bg-muted/40 p-6 text-center sm:min-h-[400px] sm:p-8">
                <div>
                  <FileText className="mx-auto size-8 text-muted-foreground" />
                  <h2 className="mt-4 text-lg font-semibold">No submission selected</h2>
                  <p className="mt-2 text-sm font-semibold text-muted-foreground">Select a submission from the queue.</p>
                </div>
              </div>
            )}
          </section>
        </div>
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
