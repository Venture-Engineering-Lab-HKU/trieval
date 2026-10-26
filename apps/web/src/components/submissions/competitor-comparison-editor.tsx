'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { competitorSchema, type GrowthCompetitor } from '@/lib/workspace/submissions/growth/contracts'
import { SubmissionActionDialog } from './submission-action-dialog'

export function CompetitorComparisonEditor({ initial, pending, error, save, onClose, reloadSaved }: {
  initial: GrowthCompetitor; pending: boolean; error: string | null; save: (entry: GrowthCompetitor) => Promise<boolean>; onClose: () => void
  reloadSaved?: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [validation, setValidation] = useState<string | null>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = competitorSchema.safeParse(draft)
    if (!parsed.success) { setValidation(parsed.error.issues[0]?.message || 'Check the comparison.'); return }
    if (await save({ ...parsed.data, updatedAt: new Date().toISOString() })) onClose()
  }
  return <SubmissionActionDialog label="Competitor comparison" eyebrow="Source-backed comparison" title="Edit competitor comparison" description="Keep facts separate from proposed differences. Source excerpts retain the original research." onClose={onClose}>
    <form onSubmit={submit} noValidate className="space-y-4">
      {(['companyName', 'sourceUrl'] as const).map(field => <Field key={field} label={field === 'companyName' ? 'Company name' : 'Source link'} required>
        {control => <Input {...control} type={field === 'sourceUrl' ? 'url' : 'text'} value={draft[field]} maxLength={field === 'companyName' ? 120 : 2000} onChange={event => setDraft({ ...draft, [field]: event.target.value })} />}
      </Field>)}
      <Field label="Alternative type">{control => <NativeSelect {...control} value={draft.kind} onChange={event => setDraft({ ...draft, kind: event.target.value as GrowthCompetitor['kind'] })}>{['Direct', 'Indirect', 'Workaround'].map(kind => <option key={kind}>{kind}</option>)}</NativeSelect>}</Field>
      {([{ field: 'companySummary', label: 'What they do' }, { field: 'similarity', label: 'Customer or problem overlap' }, { field: 'difference', label: 'Proposed difference to test' }, { field: 'nextTest', label: 'Next test' }, { field: 'pricing', label: 'Pricing, if sourced' }] as const).map(({ field, label }) => <Field key={field} label={label}>
        {control => <Textarea {...control} value={draft[field]} maxLength={field === 'pricing' ? 500 : 1000} onChange={event => setDraft({ ...draft, [field]: event.target.value })} />}
      </Field>)}
      {validation || error ? <p role="alert" className="text-sm text-destructive">{validation || error}</p> : null}
      {error && reloadSaved ? <Button type="button" variant="outline" onClick={reloadSaved}>Reload saved work; keep this draft</Button> : null}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save comparison'}</Button></div>
    </form>
  </SubmissionActionDialog>
}
