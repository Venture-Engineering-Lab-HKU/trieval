'use client'

import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Dialog } from '@/components/ui/dialog'

// Hook-free presentation. Callers own choices, labels, read readiness, busy and
// dismissal policy, validation and distinct immediate/approval command behavior.
export function HumanAssignmentForm({ decks, evaluators, deckId, evaluatorId, panelName, submitting, submitDisabled,
  onDeckChange, onEvaluatorChange, onPanelNameChange, onSubmit, onClose, evaluatorHint,
  deckLabel = 'Submission', submitLabel = 'Assign', busyLabel = 'Assigning…',
}: {
  decks: Array<{ value: string; label: string }>
  evaluators: Array<{ value: string; label: string }>
  deckId: string
  evaluatorId: string
  panelName: string
  submitting: boolean
  submitDisabled: boolean
  onDeckChange: (value: string) => void
  onEvaluatorChange: (value: string) => void
  onPanelNameChange: (value: string) => void
  onSubmit: () => void
  onClose: () => void
  evaluatorHint?: string
  deckLabel?: string
  submitLabel?: string
  busyLabel?: string
}) {
  return <Dialog label="Assign evaluator" onClose={onClose} className="max-w-[640px]">
    <section className="min-w-0 bg-card text-card-foreground" aria-busy={submitting}>
      <div className="flex items-start justify-between gap-4 border-b border-border p-4 sm:p-5">
        <div>
          <h2 className="text-xl font-black">Assign evaluator</h2>
          <p className="mt-1 text-sm font-semibold leading-5 text-muted-foreground">Give a reviewer access to score this submission.</p>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close assignment form"><X className="size-5" /></Button>
      </div>
      <div className="min-w-0 space-y-4 p-4 sm:p-5">
        <Field label={deckLabel}>{control => <NativeSelect {...control} value={deckId} onChange={event => onDeckChange(event.target.value)}>
          <option value="">Select {deckLabel.toLowerCase()}</option>{decks.map(deck => <option key={deck.value} value={deck.value}>{deck.label}</option>)}
        </NativeSelect>}</Field>
        <Field label="Evaluator" hint={evaluatorHint || (evaluators.length === 0 ? 'No evaluators available.' : undefined)}>
          {control => <NativeSelect {...control} value={evaluatorId} onChange={event => onEvaluatorChange(event.target.value)}>
            <option value="">Select evaluator</option>{evaluators.map(evaluator => <option key={evaluator.value} value={evaluator.value}>{evaluator.label}</option>)}
          </NativeSelect>}
        </Field>
        <Field label="Panel name" hint="Optional — use this to group evaluator decisions.">{control => <Input {...control} value={panelName} onChange={event => onPanelNameChange(event.target.value)} placeholder="e.g. Human Panel 1" />}</Field>
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" onClick={onSubmit} disabled={submitDisabled}>{submitting ? busyLabel : submitLabel}</Button>
      </div>
    </section>
  </Dialog>
}
