'use client'

import { useEffect, useMemo, useState } from 'react'
import { FileText, Plus, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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

const STATUS_LABELS: Record<string, string> = {
  uploaded: 'Ready', assigned: 'Assigned', evaluating: 'Evaluating',
  completed: 'Completed', failed: 'Failed', pending: 'Pending',
}

function StatusPill({ status }: { status: string }) {
  const cls =
    status === 'completed' || status === 'assigned'
      ? 'border-[#c8efb1] bg-[#e2f6d5] text-[#163300]'
      : status === 'evaluating' || status === 'pending'
        ? 'border-[#f0dda0] bg-[#fff7d6] text-[#5a4700]'
        : status === 'failed'
          ? 'border-[#f4c7c7] bg-[#fde8e8] text-[#8a1f1f]'
          : 'border-[rgba(14,15,12,0.12)] bg-white text-[#454745]'
  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-black ${cls}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  )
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
    setLoading(true)
    try {
      const [dr, er, rr] = await Promise.all([
        authFetch('/api/decks'),
        authFetch('/api/admin/evaluators'),
        authFetch('/api/human-assignment-requests?status=pending'),
      ])
      if (!dr.ok) throw new Error()
      const deckPayload = await dr.json()
      const evalPayload = er.ok ? await er.json() : { data: [] }
      const requestPayload = rr.ok ? await rr.json() : { data: [] }
      const allDecks: DeckRow[] = Array.isArray(deckPayload) ? deckPayload : (deckPayload.data ?? [])
      const humanDecks = allDecks.filter(
        (d) => d.requested_evaluation_mode === 'human' || d.requested_evaluation_mode === 'hybrid'
      )
      const visible = humanDecks.length > 0 ? humanDecks : allDecks
      setDecks(visible)
      setEvaluators(evalPayload.data ?? [])
      setPendingRequests(requestPayload.data ?? [])
      if (visible.length > 0) setSelectedDeckId(visible[0].deck_id)
    } catch {
      toast.error('Failed to load data')
    } finally {
      setLoading(false)
    }
  }

  const loadAssignments = async (deckId: string) => {
    if (!deckId) { setAssignments([]); return }
    try {
      const res = await authFetch(`/api/admin/human-assignments?deck_id=${deckId}`)
      if (!res.ok) throw new Error()
      const payload = await res.json()
      setAssignments(payload.data ?? [])
    } catch { setAssignments([]) }
  }

  const loadPendingRequests = async () => {
    try {
      const res = await authFetch('/api/human-assignment-requests?status=pending')
      if (!res.ok) throw new Error()
      const payload = await res.json()
      setPendingRequests(payload.data ?? [])
    } catch {
      setPendingRequests([])
    }
  }

  useEffect(() => { void load() }, [])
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

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-3 py-3 text-[#0e0f0c] sm:px-6 sm:py-4 lg:px-8">
      <main className="mx-auto w-full max-w-[1440px] space-y-4">

        {/* Header */}
        <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
          <div className="grid gap-4 xl:grid-cols-[minmax(220px,0.72fr)_minmax(340px,0.9fr)_auto] xl:items-center">
            <div>
              <p className="text-xs font-black uppercase text-[#454745]">Program Lead</p>
              <h1 className="mt-1 text-2xl font-black leading-tight sm:text-3xl sm:leading-none">Human review</h1>
            </div>
            <div className="relative">
              <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
              <Input
                placeholder="Search submission, status, notes…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-12 rounded-full pl-11 font-semibold"
              />
            </div>
            <Button
              onClick={() => setPanelOpen(true)}
              disabled={!selectedDeck || evaluators.length === 0}
              className="h-12 w-full rounded-full px-5 font-black xl:w-auto"
            >
              <Plus className="size-4" />
              Assign evaluator
            </Button>
          </div>
        </section>

        <div className="grid gap-5 xl:grid-cols-[460px_minmax(0,1fr)]">
          {/* Queue */}
          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:rounded-[28px] sm:p-5 xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)]">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl font-black">Review queue</h2>
              <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                {decks.length} submissions
              </Badge>
            </div>
            <div className="mt-4 flex snap-x gap-3 overflow-x-auto pb-1 xl:mt-5 xl:block xl:max-h-[calc(100vh-210px)] xl:space-y-3 xl:overflow-y-auto xl:pr-1">
              {filteredDecks.length === 0 ? (
                <div className="rounded-[22px] bg-[#fbfcf8] p-5 text-sm font-semibold text-[#454745]">
                  No submissions match the search.
                </div>
              ) : (
                filteredDecks.map((deck) => {
                  const isSelected = deck.deck_id === selectedDeckId
                  return (
                    <button
                      key={deck.deck_id}
                      type="button"
                      onClick={() => setSelectedDeckId(deck.deck_id)}
                      className={`w-[min(82vw,320px)] shrink-0 snap-start rounded-[20px] border p-3.5 text-left transition sm:w-[360px] xl:w-full xl:p-4 ${
                        isSelected
                          ? 'border-[#163300] bg-[#e2f6d5]'
                          : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate font-black">{teamName(deck.teams)}</div>
                          <div className="mt-1 text-xs font-bold text-[#454745]">
                            {versionLabel(deck)} / {reviewModeLabel(deck.requested_evaluation_mode)}
                          </div>
                        </div>
                        <StatusPill status={deck.status} />
                      </div>
                      <div className="mt-2 line-clamp-2 text-sm font-semibold text-[#454745]">
                        {deck.request_notes ?? 'No request notes.'}
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </section>

          {/* Detail */}
          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:rounded-[28px] sm:p-6">
            {selectedDeck ? (
              <div className="space-y-6">
                {pendingRequests.length > 0 ? (
                  <section className="rounded-[22px] border border-[#f0dda0] bg-[#fff7d6] p-5">
                    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                      <div>
                        <h3 className="text-lg font-black">Pending approvals</h3>
                        <p className="mt-1 text-sm font-semibold text-[#5a4700]">
                          Assignment requests waiting for a team owner decision.
                        </p>
                      </div>
                      <Badge variant="outline" className="w-fit rounded-full border-[#d9bf62] bg-white px-3 py-1 font-black">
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
                          <div key={request.request_id} className="grid gap-3 rounded-[18px] bg-white p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                            <div className="min-w-0">
                              <div className="truncate font-black">{team?.team_name ?? cohort?.name ?? 'Team submission'}</div>
                              <div className="mt-1 text-xs font-bold text-[#454745]">
                                {versionLabel({
                                  branch_name: deck?.branch_name ?? null,
                                  branch_order: deck?.branch_order ?? null,
                                })} / {ev?.email ?? ev?.full_name ?? request.evaluator_user_id}
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                              <Button
                                size="sm"
                                onClick={() => decideRequest(request.request_id, 'approve')}
                                disabled={decidingRequestId === request.request_id}
                                className="rounded-full font-black"
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => decideRequest(request.request_id, 'reject')}
                                disabled={decidingRequestId === request.request_id}
                                className="rounded-full font-black"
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
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex flex-wrap gap-2">
                      <StatusPill status={selectedDeck.status} />
                      <Badge variant="outline" className="rounded-full px-3 py-1 font-black">{versionLabel(selectedDeck)}</Badge>
                      <Badge variant="secondary" className="rounded-full px-3 py-1 font-black">{reviewModeLabel(selectedDeck.requested_evaluation_mode)}</Badge>
                    </div>
                    <h2 className="mt-4 text-3xl font-black leading-none">{teamName(selectedDeck.teams)}</h2>
                  </div>
                  <Button onClick={() => setPanelOpen(true)} className="hidden h-11 rounded-full px-5 font-black sm:inline-flex">
                    Assign evaluator
                  </Button>
                </div>

                <section className="rounded-[22px] bg-[#fbfcf8] p-5">
                  <h3 className="text-lg font-black">Request notes</h3>
                  <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
                    {selectedDeck.request_notes ?? 'No request notes provided.'}
                  </p>
                </section>

                <section className="rounded-[22px] bg-[#fbfcf8] p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-black">Assignments</h3>
                    <Button variant="outline" size="sm" onClick={() => setPanelOpen(true)} className="hidden rounded-full font-black sm:inline-flex">
                      Add evaluator
                    </Button>
                  </div>
                  <div className="mt-4 space-y-2">
                    {assignments.length === 0 ? (
                      <div className="rounded-[20px] border border-dashed border-[rgba(14,15,12,0.14)] bg-white p-5 text-center text-sm font-semibold text-[#454745]">
                        No human assignments yet.
                      </div>
                    ) : (
                      assignments.map((a) => {
                        const ev = a.evaluator_user_id ? evaluatorMap.get(a.evaluator_user_id) : null
                        return (
                          <div key={a.assignment_id} className="grid gap-3 rounded-[18px] bg-white p-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                            <div>
                              <div className="font-black">{ev?.email ?? ev?.full_name ?? a.evaluator_user_id ?? 'Evaluator'}</div>
                              <div className="mt-0.5 text-xs font-bold text-[#454745]">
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
              <div className="grid min-h-[280px] place-items-center rounded-[22px] bg-[#fbfcf8] p-6 text-center sm:min-h-[400px] sm:p-8">
                <div>
                  <FileText className="mx-auto size-8 text-[#454745]" />
                  <h2 className="mt-4 text-2xl font-black">No submission selected</h2>
                  <p className="mt-2 text-sm font-semibold text-[#454745]">Select a submission from the queue.</p>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Assign modal */}
      {panelOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0e0f0c]/55 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <section className="max-h-[92dvh] w-full max-w-[560px] overflow-y-auto rounded-t-[28px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px] sm:rounded-[32px]">
            <div className="flex items-start justify-between gap-4 border-b border-[rgba(14,15,12,0.10)] p-4 sm:p-6">
              <div>
                <p className="text-xs font-black uppercase text-[#454745]">Human review</p>
                <h2 className="mt-1 text-2xl font-black">Assign evaluator</h2>
              </div>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                className="grid size-11 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5]"
                aria-label="Close assignment form"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="space-y-4 p-4 sm:p-6">
              <div className="space-y-2">
                <Label className="text-sm font-black">Submission</Label>
                <Select value={selectedDeckId} onValueChange={setSelectedDeckId}>
                  <SelectTrigger><SelectValue placeholder="Select submission" /></SelectTrigger>
                  <SelectContent>
                    {decks.map((d) => (
                      <SelectItem key={d.deck_id} value={d.deck_id}>
                        {teamName(d.teams)} / {versionLabel(d)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-black">Evaluator</Label>
                <Select value={selectedEvaluatorId} onValueChange={setSelectedEvaluatorId}>
                  <SelectTrigger><SelectValue placeholder="Select evaluator" /></SelectTrigger>
                  <SelectContent>
                    {evaluators.map((e) => (
                      <SelectItem key={e.user_id} value={e.user_id}>
                        {e.email ?? e.full_name ?? e.user_id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-black">Panel name</Label>
                <Input
                  value={panelName}
                  onChange={(e) => setPanelName(e.target.value)}
                  placeholder="e.g. Human Panel 1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 border-t border-[rgba(14,15,12,0.10)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex sm:justify-end sm:p-5">
              <Button variant="outline" onClick={() => setPanelOpen(false)} className="rounded-full font-black">
                Cancel
              </Button>
              <Button
                onClick={handleAssign}
                disabled={submitting || !selectedDeckId || !selectedEvaluatorId}
                className="rounded-full font-black"
              >
                {submitting ? 'Assigning…' : 'Assign'}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
