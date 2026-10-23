'use client'

import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCompetitorComparisons } from '@/lib/workspace/submissions/client/use-competitor-comparisons'
import {
  COMPETITOR_FIELD_LIMITS, MAX_COMPETITOR_COMPARISONS, competitorComparisonsCsv, emptyCompetitorDraft,
  type CompetitorComparison, type CompetitorDraft, type CompetitorFieldErrors,
} from '@/lib/workspace/submissions/competitor-comparison'
import { SubmissionActionDialog } from './submission-action-dialog'

const TEXT_FIELDS: Array<{ field: keyof CompetitorDraft; label: string; hint: string }> = [
  { field: 'companySummary', label: 'What does the company do?', hint: 'Summarize what the linked source says.' },
  { field: 'similarity', label: 'What overlaps with your idea?', hint: 'Compare the customer, problem or solution.' },
  { field: 'difference', label: 'What is your proposed difference?', hint: 'Record a difference to check, rather than assuming it is an advantage.' },
  { field: 'nextTest', label: 'How could you test that difference?', hint: 'Optional: a customer question, small test or evidence to collect.' },
]

export function CompetitorComparisons({ actorId, versionId }: { actorId: string; versionId: string }) {
  const headingId = useId()
  const comparisons = useCompetitorComparisons({ actorId, versionId })
  const [draft, setDraft] = useState<CompetitorDraft | null>(null)
  const [editingId, setEditingId] = useState<string | undefined>()
  const [fields, setFields] = useState<CompetitorFieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)

  const open = (entry?: CompetitorComparison) => {
    setDraft(entry ? { ...entry } : emptyCompetitorDraft())
    setEditingId(entry?.id)
    setFields({})
    setFormError(null)
  }
  const change = (field: keyof CompetitorDraft, value: string) => {
    setDraft((current) => current ? { ...current, [field]: value } : current)
    setFields((current) => ({ ...current, [field]: undefined }))
    setFormError(null)
  }
  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!draft) return
    const result = comparisons.save(draft, editingId)
    if (result.ok) { setDraft(null); setFormError(null); return }
    setFields(result.fields || {})
    setFormError(result.error)
  }
  const exportCsv = () => {
    let url: string | null = null
    try {
      url = URL.createObjectURL(new Blob([competitorComparisonsCsv(comparisons.entries)], { type: 'text/csv;charset=utf-8;' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `competitor-comparisons-${versionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}.csv`
      anchor.click()
      setExportError(null)
    } catch {
      setExportError('The download could not be created. Try again.')
    } finally {
      if (url) URL.revokeObjectURL(url)
    }
  }

  return (
    <section aria-labelledby={headingId} className="mt-5 min-w-0 space-y-4 rounded-[var(--radius-panel)] border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="text-2xl font-bold">Competitor comparisons</h2>
          <p className="mt-1 text-sm text-muted-foreground">Manual notes for this version. Saved only in this browser for your account; not shared with your team or used in AI scores.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {comparisons.entries.length > 0 ? <Button type="button" variant="outline" onClick={exportCsv} disabled={!comparisons.ready}>Download CSV</Button> : null}
          <Button type="button" onClick={() => open()} disabled={!comparisons.ready || comparisons.entries.length >= MAX_COMPETITOR_COMPARISONS}>Add competitor</Button>
        </div>
      </div>
      {comparisons.loading ? <p role="status" className="text-sm text-muted-foreground">Loading saved comparisons…</p> : null}
      {comparisons.error ? <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{comparisons.error}</p><Button type="button" variant="outline" onClick={comparisons.reloadSaved}>Reload saved comparisons</Button></div> : null}
      {exportError ? <p role="alert" className="text-sm text-destructive">{exportError}</p> : null}
      {comparisons.ready && comparisons.entries.length === 0 ? <p className="text-sm text-muted-foreground">Add a company and its source link, then compare what overlaps and what you would do differently.</p> : null}
      {comparisons.entries.length > 0 ? (
        <Table scrollLabel="Competitor comparison table">
          <TableCaption>Up to {MAX_COMPETITOR_COMPARISONS} manually entered companies. Differences are proposals to test, not verified competitive advantages.</TableCaption>
          <TableHeader><TableRow><TableHead scope="col">Company</TableHead><TableHead scope="col">Similarity</TableHead><TableHead scope="col">Difference to test</TableHead><TableHead scope="col">Next test</TableHead><TableHead scope="col">Manage</TableHead></TableRow></TableHeader>
          <TableBody>{comparisons.entries.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell className="max-w-sm whitespace-normal break-words align-top"><p className="font-semibold">{entry.companyName}</p><p className="mt-1">{entry.companySummary}</p><a className="mt-2 inline-block underline" href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Source for {entry.companyName}</a></TableCell>
              <TableCell className="max-w-sm whitespace-normal break-words align-top">{entry.similarity}</TableCell>
              <TableCell className="max-w-sm whitespace-normal break-words align-top">{entry.difference}</TableCell>
              <TableCell className="max-w-sm whitespace-normal break-words align-top">{entry.nextTest || 'Not recorded'}</TableCell>
              <TableCell className="align-top"><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={!comparisons.ready} onClick={() => open(entry)} aria-label={`Edit ${entry.companyName}`}>Edit</Button><Button type="button" variant="ghost" size="sm" disabled={!comparisons.ready} onClick={() => comparisons.remove(entry.id)} aria-label={`Remove ${entry.companyName}`}>Remove</Button></div></TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      ) : null}
      {draft ? (
        <SubmissionActionDialog label="Competitor comparison" eyebrow="Manual comparison" title={editingId ? 'Edit competitor comparison' : 'Add competitor comparison'} description="Use a source you have checked. These notes do not change the evaluation." onClose={() => setDraft(null)}>
          <form onSubmit={save} noValidate className="space-y-5">
            <Field label="Company name" required error={fields.companyName}>{(control) => <Input {...control} value={draft.companyName} maxLength={COMPETITOR_FIELD_LIMITS.companyName} onChange={(event) => change('companyName', event.target.value)} />}</Field>
            <Field label="Source link" required error={fields.sourceUrl} hint="Paste the company or directory page you used.">{(control) => <Input {...control} type="url" value={draft.sourceUrl} maxLength={COMPETITOR_FIELD_LIMITS.sourceUrl} onChange={(event) => change('sourceUrl', event.target.value)} />}</Field>
            {TEXT_FIELDS.map(({ field, label, hint }) => <Field key={field} label={label} hint={hint} required={field !== 'nextTest'} error={fields[field]}>{(control) => <Textarea {...control} value={draft[field]} maxLength={COMPETITOR_FIELD_LIMITS[field]} onChange={(event) => change(field, event.target.value)} />}</Field>)}
            {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
            {comparisons.conflict ? <Button type="button" variant="outline" onClick={comparisons.reloadSaved}>Reload saved comparisons</Button> : null}
            <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancel</Button><Button type="submit" disabled={!comparisons.ready}>Save in this browser</Button></div>
          </form>
        </SubmissionActionDialog>
      ) : null}
    </section>
  )
}
