'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import type { Company, Program } from '@/lib/workspace/submissions/intelligence/contracts'
import { researchPreview, researchText, sourceHost } from '@/lib/workspace/submissions/intelligence/presentation'

const linkProps = { target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' as const }
const PAGE_SIZE = 6

export function CompanyResults({ companies, savedIds, disabled, onSave }: {
  companies: Company[]; savedIds: string[]; disabled: boolean; onSave: (company: Company) => void
}) {
  const [visible, setVisible] = useState(PAGE_SIZE)
  return <div className="min-w-0 space-y-3">
    <ul aria-label="Competitors" className="min-w-0 divide-y divide-border">
      {companies.slice(0, visible).map((company, index) => <li key={company.id} className="min-w-0 py-5 first:pt-0">
        <div className="flex min-w-0 items-start gap-3 sm:gap-5">
          <span aria-hidden="true" className="w-6 shrink-0 pt-1 text-xs tabular-nums text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="line-clamp-2 text-base font-semibold [overflow-wrap:anywhere]"><a href={company.website || company.sourceUrl} {...linkProps} className="hover:underline">{company.name}</a></h3>
                <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{sourceHost(company.website || company.sourceUrl)}</p>
              </div>
              <Button type="button" variant={savedIds.includes(company.id) ? 'secondary' : 'outline'} size="sm" className="shrink-0" disabled={disabled} onClick={() => onSave(company)} aria-label={`${savedIds.includes(company.id) ? 'Unsave' : 'Save'} ${company.name}`}>{savedIds.includes(company.id) ? 'Saved' : 'Save'}</Button>
            </div>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{company.relevance ? <span className="font-medium">Potential overlap: </span> : null}{researchPreview(company.relevance || company.description) || 'Open the source to learn more about this company.'}</p>
            <details className="group mt-3 min-w-0">
              <summary className="w-fit cursor-pointer text-xs font-semibold underline-offset-4 hover:underline">Details &amp; sources<span className="sr-only"> for {company.name}</span></summary>
              <div className="mt-4 min-w-0 space-y-4 border-l border-border pl-4 text-sm [overflow-wrap:anywhere]">
                {company.relevance ? <div><h4 className="mb-1 text-xs font-semibold text-muted-foreground">Potential overlap · AI interpretation</h4><p className="leading-relaxed">{researchText(company.relevance)}</p></div> : null}
                {company.description ? <div><h4 className="mb-2 text-xs font-semibold text-muted-foreground">{company.source === 'web' ? 'Website excerpt' : 'Crunchbase description'}</h4><blockquote className="max-w-3xl leading-relaxed text-muted-foreground">{researchText(company.description)}</blockquote></div> : null}
                {company.facts.length ? <dl className="grid min-w-0 gap-3 sm:grid-cols-2">{company.facts.map(item => <div key={item.label} className="min-w-0"><dt className="text-xs text-muted-foreground">{item.label}</dt><dd className="mt-1">{item.value}</dd></div>)}</dl> : null}
                <a href={company.sourceUrl} {...linkProps} className="inline-block text-xs font-semibold underline underline-offset-4">View source ↗</a>
              </div>
            </details>
          </div>
        </div>
      </li>)}
    </ul>
    {companies.length > visible ? <Button type="button" size="sm" variant="outline" onClick={() => setVisible(count => count + PAGE_SIZE)}>Show more competitors ({companies.length - visible})</Button> : null}
  </div>
}

export function ProgramResults({ programs, savedIds, disabled, onSave }: {
  programs: Program[]; savedIds: string[]; disabled: boolean; onSave: (program: Program) => void
}) {
  const [visible, setVisible] = useState(PAGE_SIZE)
  return <div className="min-w-0 space-y-3">
    <ul aria-label="Programs and competitions" className="min-w-0 divide-y divide-border">{programs.slice(0, visible).map(program => <li key={program.id} className="min-w-0 py-5 first:pt-0">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1"><p className="mb-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{program.kind} · {program.organizer}</p><h3 className="line-clamp-2 text-base font-semibold [overflow-wrap:anywhere]"><a href={program.sourceUrl} {...linkProps} className="hover:underline">{researchText(program.name)}</a></h3></div>
        <Button type="button" variant={savedIds.includes(program.id) ? 'secondary' : 'outline'} size="sm" className="shrink-0" disabled={disabled} onClick={() => onSave(program)} aria-label={`${savedIds.includes(program.id) ? 'Unsave' : 'Save'} ${program.name}`}>{savedIds.includes(program.id) ? 'Saved' : 'Save'}</Button>
      </div>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{researchPreview(program.description)}</p>
      <p className="mt-2 text-xs font-medium [overflow-wrap:anywhere]">{program.applicationStatus}{program.deadlineDate ? `: ${program.deadlineDate} · Confirm the current intake` : ''}</p>
      <details className="mt-3 min-w-0"><summary className="w-fit cursor-pointer text-xs font-semibold underline-offset-4 hover:underline">Details &amp; sources<span className="sr-only"> for {program.name}</span></summary>
        <div className="mt-4 min-w-0 space-y-3 border-l border-border pl-4 text-sm [overflow-wrap:anywhere]">
          <p className="max-w-3xl leading-relaxed text-muted-foreground">{researchText(program.description)}</p>
          {program.applicationEvidence ? <blockquote className="leading-relaxed">{researchText(program.applicationEvidence)}</blockquote> : null}
          <a href={program.sourceUrl} {...linkProps} className="inline-block text-xs font-semibold underline underline-offset-4">Visit organizer ↗</a>
        </div>
      </details>
    </li>)}</ul>
    {programs.length > visible ? <Button type="button" size="sm" variant="outline" onClick={() => setVisible(count => count + PAGE_SIZE)}>Show more programs ({programs.length - visible})</Button> : null}
  </div>
}
export function SavedProgramRow({ item, disabled, onStatus, onRemove, onTask }: {
  item: { program: Program; status: 'saved' | 'preparing' | 'applied'; notes: string }; disabled: boolean
  onStatus: (status: 'saved' | 'preparing' | 'applied') => void; onRemove: () => void; onTask: () => void
}) {
  return <li className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-4"><div className="min-w-0 flex-1"><a href={item.program.sourceUrl} {...linkProps} className="text-sm font-semibold [overflow-wrap:anywhere] hover:underline">{item.program.name} ↗</a><p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{item.program.organizer}</p>{item.notes ? <p className="mt-2 text-sm [overflow-wrap:anywhere]">{item.notes}</p> : null}</div>
    <div className="flex max-w-full flex-wrap items-center gap-2"><NativeSelect className="min-h-9 w-auto py-1" aria-label={`Application status for ${item.program.name}`} value={item.status} disabled={disabled} onChange={event => onStatus(event.target.value as 'saved' | 'preparing' | 'applied')}><option value="saved">Saved</option><option value="preparing">Preparing</option><option value="applied">Applied</option></NativeSelect>
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onTask}>Add to action plan</Button><Button type="button" size="sm" variant="ghost" disabled={disabled} aria-label={`Remove ${item.program.name}`} onClick={onRemove}>Remove</Button></div>
  </li>
}
