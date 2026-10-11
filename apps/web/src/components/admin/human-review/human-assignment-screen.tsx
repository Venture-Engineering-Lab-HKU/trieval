'use client'

import type { ReactNode } from 'react'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ContentState } from '@/components/layout/content-state'
import { SectionHeading } from '@/components/layout/section-heading'
import { ReviewStatusPill } from '@/components/evaluation/review-status-pill'
import { teamName, formatReviewMode, getVersionLabel } from '@/lib/workspace/reviews/admin-display'
import type { DeckRow, EvaluatorRow, HumanAssignmentRow, ReviewReadState } from '@/lib/workspace/reviews/admin-contracts'
import { AdminOperationsHero, AdminOperationsPanel, AdminOperationsShell, AdminOperationsSplitLayout, AdminOperationsStats } from '../admin-operations'

export function HumanAssignmentScreen({ decks, filteredDecks, selectedDeck, selectedDeckId, evaluators, evaluatorMap, assignments,
  decksState, evaluatorsState, assignmentsState, showingAllDecksFallback, search, onSearchChange, onSelectDeck, onOpenAssignment,
  onRetryDecks, onRetryEvaluators, onRetryAssignments, assignmentForm,
}: {
  decks: DeckRow[]
  filteredDecks: DeckRow[]
  selectedDeck: DeckRow | null
  selectedDeckId: string
  evaluators: EvaluatorRow[]
  evaluatorMap: Map<string, EvaluatorRow>
  assignments: HumanAssignmentRow[]
  decksState: ReviewReadState
  evaluatorsState: ReviewReadState
  assignmentsState: ReviewReadState
  showingAllDecksFallback: boolean
  search: string
  onSearchChange: (value: string) => void
  onSelectDeck: (id: string) => void
  onOpenAssignment: () => void
  onRetryDecks: () => void
  onRetryEvaluators: () => void
  onRetryAssignments: () => void
  assignmentForm?: ReactNode
}) {
  const value = (state: ReviewReadState, count: number) => state === 'ready' ? count : state === 'loading' ? 'Loading' : 'Unavailable'
  const canOpen = decksState === 'ready' && evaluatorsState === 'ready' && !!selectedDeck && evaluators.length > 0
  const pending = assignments.filter(assignment => assignment.status === 'pending').length
  return <AdminOperationsShell>
    <AdminOperationsHero eyebrow="Admin human review" title="Assignments" description="Assign evaluators to human-review decks and inspect the current assignment queue."
      actions={<Button type="button" onClick={onOpenAssignment} disabled={!canOpen}><Plus aria-hidden="true" className="size-4" />Assign evaluator</Button>}>
      <AdminOperationsStats columnsClassName="grid-cols-2 sm:grid-cols-4" items={[
        { label: 'Decks', value: value(decksState, decks.length) }, { label: 'Evaluators', value: value(evaluatorsState, evaluators.length) },
        { label: 'Assignments', value: value(assignmentsState, assignments.length) }, { label: 'Pending', value: value(assignmentsState, pending) },
      ]} />
      {decksState === 'ready' && showingAllDecksFallback ? <p className="mt-4 text-sm text-muted-foreground">Showing all decks: no human or hybrid requests are present.</p> : null}
      <div className="mt-5 max-w-xl"><Field label="Search review queue" hint="Search team, version, status, review mode or request notes.">
        {control => <div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input {...control} type="search" value={search} onChange={event => onSearchChange(event.target.value)} placeholder="Search review candidates…" className="pl-10" /></div>}
      </Field></div>
    </AdminOperationsHero>
    {evaluatorsState === 'loading' ? <ContentState kind="loading" description="Loading evaluator directory…" />
      : evaluatorsState === 'unavailable' ? <ContentState kind="unavailable" title="Evaluators unavailable" description="Review assignments can still be inspected, but evaluator names may be incomplete. Retry before assigning a reviewer."
        action={<Button type="button" variant="outline" onClick={onRetryEvaluators}>Retry evaluators</Button>} />
        : evaluators.length === 0 ? <ContentState kind="empty" title="No evaluators available" description="No active assignable users are available in your current access scope." /> : null}
    <div className="@container min-w-0">
      <AdminOperationsSplitLayout columnsClassName="@6xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]"
        sidebar={<AdminOperationsPanel>
          <SectionHeading title="Review queue" description={decksState === 'ready' ? `${filteredDecks.length} visible / ${decks.length} decks` : 'Review queue read status'} />
          {decksState === 'loading' ? <ContentState className="mt-5" kind="loading" description="Loading review decks…" />
            : decksState === 'unavailable' ? <ContentState className="mt-5" kind="unavailable" title="Review decks unavailable" description="The review queue could not be loaded. This is not an empty queue."
              action={<Button type="button" variant="outline" onClick={onRetryDecks}>Retry review decks</Button>} />
              : filteredDecks.length === 0 ? <ContentState className="mt-5" kind={decks.length === 0 ? 'empty' : 'no-matches'} title={decks.length === 0 ? 'No review decks' : 'No decks match this search'} description="Try a broader search to bring review candidates back into the queue." />
                : <div role="group" aria-label="Select a human-review deck" className="mt-5 grid min-w-0 gap-3 @xl:grid-cols-2 @6xl:grid-cols-1">{filteredDecks.map(deck => {
                  const selected = selectedDeckId === deck.deck_id
                  return <Button key={deck.deck_id} type="button" variant="outline" aria-pressed={selected} onClick={() => onSelectDeck(deck.deck_id)}
                    className={`h-auto w-full flex-col items-stretch whitespace-normal break-words p-4 text-left ${selected ? 'border-primary bg-success-surface text-success hover:bg-success-surface' : 'bg-muted/40'}`}>
                    <span className="flex min-w-0 flex-wrap items-start justify-between gap-2"><span className="min-w-0 font-semibold">{teamName(deck.teams)}</span><ReviewStatusPill status={deck.status} /></span>
                    <span className="mt-1 text-xs font-normal">{getVersionLabel(deck)} / {formatReviewMode(deck.requested_evaluation_mode)}</span>
                    <span className="mt-3 text-sm font-normal">{deck.request_notes || 'No request notes.'}</span>
                  </Button>
                })}</div>}
        </AdminOperationsPanel>}
        detail={<AdminOperationsPanel className="@container">
          {selectedDeck && decksState === 'ready' ? <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap gap-2"><ReviewStatusPill status={selectedDeck.status} /><Badge variant="outline">{getVersionLabel(selectedDeck)}</Badge><Badge variant="secondary">{formatReviewMode(selectedDeck.requested_evaluation_mode)}</Badge></div>
            <SectionHeading title={teamName(selectedDeck.teams)} description={`Created ${new Date(selectedDeck.created_at).toLocaleString()}${selectedDeck.requested_at ? ` / Requested ${new Date(selectedDeck.requested_at).toLocaleString()}` : ''}`}
              actions={<Button type="button" onClick={onOpenAssignment} disabled={!canOpen}>Assign evaluator</Button>} />
            <AdminOperationsStats columnsClassName="grid-cols-2 @xl:grid-cols-3" items={[
              { label: 'Assignments', value: value(assignmentsState, assignments.length) }, { label: 'Pending', value: value(assignmentsState, pending) },
              { label: 'Mode', value: formatReviewMode(selectedDeck.requested_evaluation_mode) },
            ]} />
            <section className="min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4"><SectionHeading level={3} title="Request notes" /><p className="mt-3 break-words text-sm leading-6 text-muted-foreground">{selectedDeck.request_notes || 'No request notes were provided for this deck.'}</p></section>
            <section className="min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4">
              <SectionHeading level={3} title="Current assignments" description="Human evaluators assigned to this deck."
                actions={<Button type="button" variant="outline" onClick={onOpenAssignment} disabled={!canOpen}>Add evaluator</Button>} />
              <div className="mt-5 min-w-0 space-y-3">{assignmentsState === 'loading' ? <ContentState kind="loading" description="Loading human assignments…" />
                : assignmentsState === 'unavailable' ? <ContentState kind="unavailable" title="Assignments unavailable" description="Current assignments could not be loaded for this deck."
                  action={<Button type="button" variant="outline" onClick={onRetryAssignments}>Retry assignments</Button>} />
                  : assignments.length === 0 ? <ContentState kind="empty" description="No human assignments for this deck yet." />
                    : <ul className="min-w-0 space-y-3">{assignments.map(assignment => {
                      const evaluator = assignment.evaluator_user_id ? evaluatorMap.get(assignment.evaluator_user_id) : null
                      return <li key={assignment.assignment_id} className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-[var(--radius-control)] bg-card p-4">
                        <div className="min-w-0"><p className="break-words font-semibold">{evaluator?.email || evaluator?.full_name || assignment.evaluator_user_id || 'Evaluator'}</p>
                          <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{assignment.panel_name || 'No panel name'} / {assignment.assigned_at ? new Date(assignment.assigned_at).toLocaleString() : 'No date'}</p></div>
                        <ReviewStatusPill status={assignment.status} />
                      </li>
                    })}</ul>}
              </div>
            </section>
          </div> : <ContentState level={2} kind={decksState === 'ready' ? 'empty' : decksState} title="No review deck available"
            description={decksState === 'ready' ? 'Select a deck from the review queue.' : 'Deck details will be available after the queue loads successfully.'} />}
        </AdminOperationsPanel>} />
    </div>
    {assignmentForm}
  </AdminOperationsShell>
}
