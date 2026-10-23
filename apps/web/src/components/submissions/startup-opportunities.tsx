'use client'

import { useId } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { useStartupOpportunities } from '@/lib/workspace/submissions/client/use-startup-opportunities'
import { OPPORTUNITY_ATTENDANCE, OPPORTUNITY_SECTORS, OPPORTUNITY_STAGES } from '@/lib/workspace/submissions/startup-opportunities'

export function StartupOpportunities() {
  const headingId = useId()
  const { profile, setProfile, hasProfile, now, suggestions } = useStartupOpportunities()
  const filters = [
    { field: 'sector', label: 'Sector', options: OPPORTUNITY_SECTORS },
    { field: 'stage', label: 'Stage', options: OPPORTUNITY_STAGES },
    { field: 'attendance', label: 'Where can you participate?', options: OPPORTUNITY_ATTENDANCE },
  ] as const

  return (
    <section aria-labelledby={headingId} className="mt-5 min-w-0 space-y-4 rounded-[var(--radius-panel)] border border-border bg-card p-5">
      <div>
        <h2 id={headingId} className="text-2xl font-bold">Competitions and accelerators</h2>
        <p className="mt-1 text-sm text-muted-foreground">A short list matched to your answers, with application deadlines in the next two calendar months. Program dates may be later.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {filters.map(({ field, label, options }) => <Field key={field} label={label}>{(control) => (
          <NativeSelect {...control} value={profile[field]} onChange={(event) => { const value = event.currentTarget.value; setProfile((current) => ({ ...current, [field]: value })) }}>
            <option value="">Choose…</option>
            {options.map(({ value, label: optionLabel }) => <option key={value} value={value}>{optionLabel}</option>)}
          </NativeSelect>
        )}</Field>)}
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={profile.impact} onChange={(event) => { const impact = event.currentTarget.checked; setProfile((current) => ({ ...current, impact })) }} className="mt-1" />My solution has a social or environmental benefit.</label>
      {!hasProfile ? <p role="status" className="text-sm text-muted-foreground">Choose all three options to see relevant suggestions.</p>
        : !now ? <p role="status" className="text-sm text-muted-foreground">Checking deadline window…</p>
          : suggestions.length === 0 ? <p role="status" className="text-sm text-muted-foreground">No matching deadlines in this small checked list. This is not a global search.</p>
            : (
              <ul className="divide-y divide-border">
                {suggestions.map((opportunity) => (
                  <li key={opportunity.id} className="min-w-0 space-y-2 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold">{opportunity.name}</h3><Badge variant="outline">{opportunity.kind}</Badge></div>
                    <p className="text-sm font-semibold">Apply by <time dateTime={opportunity.deadline.kind === 'timestamp' ? opportunity.deadline.at : opportunity.deadline.date}>{opportunity.deadline.label}</time></p>
                    <p className="text-sm">{opportunity.summary}</p>
                    <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">Why it fits: </span>{opportunity.reason}</p>
                    <p className="text-sm text-muted-foreground">{opportunity.requirements}</p>
                    <p className="text-xs text-muted-foreground">{opportunity.schedule} · Source checked {opportunity.verifiedAt.slice(0, 10)}</p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button asChild variant="outline" size="sm"><a href={opportunity.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Details and application</a></Button>
                      {opportunity.eligibilityUrl ? <a className="text-sm underline" href={opportunity.eligibilityUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Eligibility and terms</a> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
      <p className="text-xs text-muted-foreground">Manually checked organizer pages. Confirm eligibility, attendance and costs with the organizer before applying.</p>
    </section>
  )
}
