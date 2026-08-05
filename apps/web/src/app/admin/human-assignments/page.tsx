'use client'

import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { FileText, Plus, Search, UserCheck, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import { toast } from 'sonner'
import { formatVersionName } from '@/lib/versions/version-format'
import {
  AdminOperationsEmptyState,
  AdminOperationsHero,
  AdminOperationsPanel,
  AdminOperationsShell,
  AdminOperationsSplitLayout,
  AdminOperationsStats,
} from '@/components/admin/admin-operations'

type DeckRow = {
  deck_id: string
  version: string
  branch_name?: string | null
  branch_order?: number | null
  status: string
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
  request_notes?: string | null
  requested_at?: string | null
  file_url?: string | null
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

function formatReviewMode(mode?: DeckRow['requested_evaluation_mode'] | null) {
  if (mode === 'human') return 'Human'
  if (mode === 'hybrid') return 'AI + Human'
  return 'AI'
}

function getVersionLabel(deck: Pick<DeckRow, 'branch_name' | 'branch_order'>) {
  return formatVersionName(deck.branch_name, deck.branch_order)
}

const STATUS_LABELS: Record<string, string> = {
  uploaded: 'Ready',
  assigned: 'Assigned',
  evaluating: 'Evaluating',
  completed: 'Completed',
  failed: 'Failed',
  pending: 'Pending',
}

function StatusPill({ status }: { status: string }) {
  const isPositive = status === 'completed' || status === 'assigned'
  const isWarning = status === 'evaluating' || status === 'pending'
  const className = isPositive
    ? 'border-[#c8efb1] bg-[#e2f6d5] text-[#163300]'
    : isWarning
      ? 'border-[#f0dda0] bg-[#fff7d6] text-[#5a4700]'
      : status === 'failed'
        ? 'border-[#f4c7c7] bg-[#fde8e8] text-[#8a1f1f]'
        : 'border-[rgba(14,15,12,0.12)] bg-white text-[#454745]'

  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-black ${className}`}>
      {STATUS_LABELS[status] || status}
    </span>
  )
}

function StatPill({ label, value }: { label: string; value: string | number }) {
  return { label, value }
}

function DetailMetric({
  label,
  value,
  icon,
}: {
  label: string
  value: string | number
  icon: ReactNode
}) {
  return (
    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
      <div className="flex items-center justify-between gap-3 text-[#454745]">
        <div className="text-xs font-black uppercase">{label}</div>
        {icon}
      </div>
      <div className="mt-2 truncate text-2xl font-black leading-none">{value}</div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label className="text-sm font-black">{label}</Label>
      {children}
    </div>
  )
}

export default function HumanAssignmentsAdminPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const [loading, setLoading] = useState(true)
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

  const stats = useMemo(() => {
    const pendingAssignments = assignments.filter((assignment) => assignment.status === 'pending').length
    return {
      decks: decks.length,
      evaluators: evaluators.length,
      selectedAssignments: assignments.length,
      pendingAssignments,
    }
  }, [assignments, decks.length, evaluators.length])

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
      setAssignPanelOpen(false)
      await loadAssignments(selectedDeckId)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to assign evaluator'
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening human review" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading human review" />
  }

  const statItems = [
    StatPill({ label: 'Decks', value: stats.decks }),
    StatPill({ label: 'Evaluators', value: stats.evaluators }),
    StatPill({ label: 'Assignments', value: stats.selectedAssignments }),
    StatPill({ label: 'Pending', value: stats.pendingAssignments }),
    ...(showingAllDecksFallback ? [StatPill({ label: 'Fallback', value: 'all decks' })] : []),
  ]

  return (
    <AdminOperationsShell>
      <AdminOperationsHero
        eyebrow="Admin human review"
        title="Assignments"
        description="Assign evaluators to human-review decks and inspect the current assignment queue."
        actions={
          <div className="grid gap-4 xl:grid-cols-[minmax(340px,0.9fr)_auto] xl:items-center">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
              <Input
                placeholder="Search deck, status, request notes"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                className="h-12 rounded-full pl-11 font-semibold"
              />
            </div>

            <Button
              onClick={() => setAssignPanelOpen(true)}
              disabled={!selectedDeck || evaluators.length === 0}
              className="h-12 rounded-full px-5 font-black"
            >
              <Plus className="size-4" />
              Assign evaluator
            </Button>
          </div>
        }
      >
        <AdminOperationsStats items={statItems} columnsClassName="sm:grid-cols-2 xl:grid-cols-5" />
      </AdminOperationsHero>

      <AdminOperationsSplitLayout
        columnsClassName="xl:grid-cols-[460px_minmax(0,1fr)]"
        sidebar={
          <AdminOperationsPanel className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black">Review queue</h2>
                <p className="mt-1 text-sm font-semibold text-[#454745]">{filteredDecks.length} visible</p>
              </div>
              <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                {decks.length} decks
              </Badge>
            </div>

            <div className="mt-5 max-h-[calc(100vh-210px)] space-y-3 overflow-y-auto pr-1">
              {filteredDecks.length === 0 ? (
                <AdminOperationsEmptyState
                  title="No decks match this search"
                  description="Try a broader search to bring review candidates back into the queue."
                />
              ) : (
                filteredDecks.map((deck) => {
                  const selected = deck.deck_id === selectedDeckId
                  return (
                    <button
                      key={deck.deck_id}
                      type="button"
                      onClick={() => setSelectedDeckId(deck.deck_id)}
                      className={`w-full rounded-[22px] border p-4 text-left transition ${
                        selected
                          ? 'border-[#163300] bg-[#e2f6d5]'
                          : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-base font-black">{teamName(deck.teams)}</div>
                          <div className="mt-1 text-xs font-bold text-[#454745]">
                            {getVersionLabel(deck)} / {formatReviewMode(deck.requested_evaluation_mode)}
                          </div>
                        </div>
                        <StatusPill status={deck.status} />
                      </div>
                      <div className="mt-3 line-clamp-2 text-sm font-semibold leading-6 text-[#454745]">
                        {deck.request_notes || 'No request notes.'}
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </AdminOperationsPanel>
        }
        detail={
          <AdminOperationsPanel className="p-6">
            {selectedDeck ? (
              <div className="space-y-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={selectedDeck.status} />
                      <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                        {getVersionLabel(selectedDeck)}
                      </Badge>
                      <Badge variant="secondary" className="rounded-full px-3 py-1 font-black">
                        {formatReviewMode(selectedDeck.requested_evaluation_mode)}
                      </Badge>
                    </div>
                    <h2 className="mt-4 text-4xl font-black leading-none tracking-normal">{teamName(selectedDeck.teams)}</h2>
                    <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                      Created {new Date(selectedDeck.created_at).toLocaleString()}
                      {selectedDeck.requested_at ? ` / Requested ${new Date(selectedDeck.requested_at).toLocaleString()}` : ''}
                    </p>
                  </div>
                  <Button onClick={() => setAssignPanelOpen(true)} className="h-12 rounded-full px-5 font-black">
                    Assign evaluator
                  </Button>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <DetailMetric label="Assignments" value={assignments.length} icon={<UserCheck className="size-4" />} />
                  <DetailMetric label="Pending" value={assignments.filter((assignment) => assignment.status === 'pending').length} icon={<Users className="size-4" />} />
                  <DetailMetric label="Mode" value={formatReviewMode(selectedDeck.requested_evaluation_mode)} icon={<FileText className="size-4" />} />
                </div>

                <section className="rounded-[24px] bg-[#fbfcf8] p-5">
                  <h3 className="text-lg font-black">Request notes</h3>
                  <p className="mt-3 text-sm font-semibold leading-6 text-[#454745]">
                    {selectedDeck.request_notes || 'No request notes were provided for this deck.'}
                  </p>
                </section>

                <section className="rounded-[24px] bg-[#fbfcf8] p-5">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h3 className="text-lg font-black">Current assignments</h3>
                      <p className="mt-1 text-sm font-semibold text-[#454745]">Human evaluators assigned to this deck.</p>
                    </div>
                    <Button variant="outline" onClick={() => setAssignPanelOpen(true)} className="rounded-full font-black">
                      Add evaluator
                    </Button>
                  </div>

                  <div className="mt-5 space-y-3">
                    {assignments.map((assignment) => {
                      const evaluator = assignment.evaluator_user_id
                        ? evaluatorMap.get(assignment.evaluator_user_id)
                        : null
                      return (
                        <div key={assignment.assignment_id} className="grid gap-3 rounded-[20px] bg-white p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                          <div className="min-w-0">
                            <div className="truncate text-base font-black">
                              {evaluator?.email || evaluator?.full_name || assignment.evaluator_user_id || 'Evaluator'}
                            </div>
                            <div className="mt-1 text-xs font-bold text-[#454745]">
                              {assignment.panel_name || 'No panel name'} / {assignment.assigned_at ? new Date(assignment.assigned_at).toLocaleString() : 'No date'}
                            </div>
                          </div>
                          <StatusPill status={assignment.status} />
                        </div>
                      )
                    })}

                    {assignments.length === 0 ? (
                      <div className="rounded-[20px] border border-dashed border-[rgba(14,15,12,0.18)] bg-white p-6 text-center text-sm font-semibold text-[#454745]">
                        No human assignments for this deck yet.
                      </div>
                    ) : null}
                  </div>
                </section>
              </div>
            ) : (
              <div className="grid min-h-[480px] place-items-center rounded-[24px] bg-[#fbfcf8] p-8 text-center">
                <div>
                  <h2 className="text-2xl font-black">No deck selected</h2>
                  <p className="mt-2 text-sm font-semibold text-[#454745]">Select a deck from the review queue.</p>
                </div>
              </div>
            )}
          </AdminOperationsPanel>
        }
      />
      {assignPanelOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e0f0c]/55 p-4 backdrop-blur-sm sm:p-6">
          <section className="w-full max-w-[640px] overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
            <div className="flex items-start justify-between gap-4 border-b border-[rgba(14,15,12,0.10)] p-6">
              <div>
                <p className="text-xs font-black uppercase text-[#454745]">Human review</p>
                <h2 className="mt-2 text-3xl font-black leading-tight">Assign evaluator</h2>
              </div>
              <button
                type="button"
                onClick={() => setAssignPanelOpen(false)}
                aria-label="Close assignment panel"
                className="grid size-10 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5]"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              <Field label="Deck">
                {decks.length > 0 ? (
                  <Select value={selectedDeckId} onValueChange={setSelectedDeckId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select deck" />
                    </SelectTrigger>
                    <SelectContent>
                      {decks.map((deck) => (
                        <SelectItem key={deck.deck_id} value={deck.deck_id}>
                          {teamName(deck.teams)} / {getVersionLabel(deck)} / {formatReviewMode(deck.requested_evaluation_mode)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="rounded-[16px] bg-[#fbfcf8] px-3 py-2 text-sm font-semibold text-[#454745]">
                    No decks available.
                  </div>
                )}
              </Field>

              <Field label="Evaluator">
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
              </Field>

              <Field label="Panel name">
                <Input
                  value={panelName}
                  onChange={(event) => setPanelName(event.target.value)}
                  placeholder="Example: Human Panel 1"
                />
              </Field>
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-[rgba(14,15,12,0.10)] p-5">
              <Button variant="outline" onClick={() => setAssignPanelOpen(false)} className="rounded-full font-black">
                Cancel
              </Button>
              <Button
                onClick={handleAssign}
                disabled={submitting || !selectedDeckId || !selectedEvaluatorId || decks.length === 0}
                className="rounded-full font-black"
              >
                {submitting ? 'Assigning...' : 'Assign evaluator'}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </AdminOperationsShell>
  )
}
