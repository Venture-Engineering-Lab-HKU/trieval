'use client'

import { AlertTriangle, ChevronDown, Eye, Layers2, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import {
  EXAMPLE_COHORTS,
  EXAMPLE_GROUPS,
  type ExampleStarter,
  exampleAssetUrl,
  type ExampleGroup,
  type ExampleSlot,
  type ExampleSource,
} from '@/lib/examples/catalog'

type ExampleLibraryProps = {
  actionLabel: string
  addedUrls?: string[]
  busy?: boolean
  mode: 'shelf' | 'single'
  onAction: (source: ExampleSource, group: ExampleGroup) => void
  onAddPair?: (group: ExampleGroup) => void
  onPreview: (url: string, name: string) => void
  selectedFilename?: string | null
  starterExamples?: ExampleStarter[]
  onStarterAction?: (example: ExampleStarter) => void
}

function sourceUrl(group: ExampleGroup, slot: ExampleSlot, source: ExampleSource) {
  return exampleAssetUrl(group.id, slot, group.sources[slot].indexOf(source))
}

function statusCopy(group: ExampleGroup) {
  if (group.status === 'complete') return 'Complete A5/A8 pair'
  if (group.status === 'ambiguous') return 'Multiple files need review'
  return 'One version is missing'
}

export function ExampleLibrary({
  actionLabel,
  addedUrls = [],
  busy = false,
  mode,
  onAction,
  onAddPair,
  onPreview,
  selectedFilename,
  starterExamples = [],
  onStarterAction,
}: ExampleLibraryProps) {
  const [query, setQuery] = useState('')
  const [cohortId, setCohortId] = useState('all')
  const [issuesOnly, setIssuesOnly] = useState(false)

  const filteredGroups = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return EXAMPLE_GROUPS.filter((group) => {
      if (cohortId !== 'all' && group.cohortId !== cohortId) return false
      if (issuesOnly && group.status === 'complete') return false
      if (!normalizedQuery) return true
      return [group.displayName, group.teamNumber, ...group.sources.a5.map((source) => source.filename), ...group.sources.a8.map((source) => source.filename)]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedQuery))
    })
  }, [cohortId, issuesOnly, query])

  const groupsByCohort = EXAMPLE_COHORTS.map((cohort) => ({
    cohort,
    groups: filteredGroups.filter((group) => group.cohortId === cohort.id),
  })).filter(({ groups }) => groups.length > 0)

  const completeCount = EXAMPLE_GROUPS.filter((group) => group.status === 'complete').length
  const issueCount = EXAMPLE_GROUPS.length - completeCount

  return (
    <div className="space-y-3">
      <div className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-3 sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[rgba(14,15,12,0.12)] bg-white px-3 py-2">
            <Search className="size-4 shrink-0 text-[#454745]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search teams or filenames"
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[#0e0f0c] outline-none placeholder:text-[#454745]/60"
              aria-label="Search examples"
            />
          </label>
          <select
            value={cohortId}
            onChange={(event) => setCohortId(event.target.value)}
            className="rounded-full border border-[rgba(14,15,12,0.12)] bg-white px-3 py-2 text-sm font-black text-[#454745] outline-none"
            aria-label="Filter examples by cohort"
          >
            <option value="all">All cohorts</option>
            {EXAMPLE_COHORTS.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.label}</option>)}
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#454745]">
          <span>{completeCount} complete pairs · {EXAMPLE_GROUPS.length} catalog entries · {EXAMPLE_GROUPS.reduce((count, group) => count + group.sources.a5.length + group.sources.a8.length, 0)} PDFs</span>
          <button
            type="button"
            onClick={() => setIssuesOnly((current) => !current)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 font-black transition',
              issuesOnly ? 'bg-amber-100 text-amber-800' : 'bg-white text-[#454745] hover:bg-amber-50 hover:text-amber-800',
            )}
          >
            <AlertTriangle className="size-3.5" />
            {issuesOnly ? 'Showing review items' : `${issueCount} need review`}
          </button>
        </div>
      </div>

      {starterExamples.length > 0 ? (
        <div className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-3 sm:p-4">
          <div className="mb-2">
            <h3 className="text-sm font-black text-[#0e0f0c]">Starter examples</h3>
            <p className="mt-0.5 text-xs font-semibold text-[#454745]">Quick single-deck samples</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {starterExamples.map((example) => {
              const isSelected = addedUrls.includes(example.fileUrl) || selectedFilename === example.name || selectedFilename === example.fileUrl.split('/').pop()
              return (
                <div key={example.id} className={cn('rounded-[16px] border p-3', isSelected ? 'border-[#163300] bg-[#e2f6d5]' : 'border-[rgba(14,15,12,0.08)] bg-[#fbfcf8]')}>
                  <p className="truncate text-xs font-black text-[#0e0f0c]">{example.name}</p>
                  <p className="mt-1 line-clamp-2 text-[10px] font-semibold text-[#454745]">{example.description}</p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPreview(example.fileUrl, example.name)}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-black text-[#454745] hover:bg-white hover:text-[#163300]"
                    >
                      <Eye className="size-3" /> Preview
                    </button>
                    {onStarterAction ? (
                      <button
                        type="button"
                        onClick={() => onStarterAction(example)}
                        disabled={isSelected}
                        className={cn('rounded-full px-2.5 py-1 text-[10px] font-black', isSelected ? 'bg-[#163300] text-[#9fe870]' : 'bg-[#e2f6d5] text-[#163300] hover:bg-[#9fe870]')}
                      >
                        {isSelected ? 'Added' : actionLabel}
                      </button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {groupsByCohort.length === 0 ? (
        <div className="rounded-[22px] border border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] px-4 py-8 text-center text-sm font-semibold text-[#454745]">
          No examples match these filters.
        </div>
      ) : groupsByCohort.map(({ cohort, groups }) => (
        <details key={cohort.id} className="group rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white" open={false}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden sm:px-5">
            <span className="min-w-0">
              <span className="block truncate text-sm font-black text-[#0e0f0c]">{cohort.label}</span>
              <span className="mt-0.5 block text-xs font-semibold text-[#454745]">{groups.length} matching team{groups.length === 1 ? '' : 's'}</span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-[#454745] transition group-open:rotate-180" />
          </summary>
          <div className="space-y-2 border-t border-[rgba(14,15,12,0.08)] p-3 sm:p-4">
            {groups.map((group) => (
              <ExampleGroupCard
                key={group.id}
                actionLabel={actionLabel}
                addedUrls={addedUrls}
                busy={busy}
                group={group}
                mode={mode}
                onAction={onAction}
                onAddPair={onAddPair}
                onPreview={onPreview}
                selectedFilename={selectedFilename}
              />
            ))}
          </div>
        </details>
      ))}
    </div>
  )
}

function ExampleGroupCard({
  actionLabel,
  addedUrls,
  busy,
  group,
  mode,
  onAction,
  onAddPair,
  onPreview,
  selectedFilename,
}: ExampleLibraryProps & { group: ExampleGroup }) {
  return (
    <article className={cn(
      'rounded-[18px] border p-3 transition sm:p-4',
      group.status === 'complete' ? 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8]' : 'border-amber-200 bg-amber-50/40',
    )}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {group.teamNumber ? <span className="rounded-full bg-[#e2f6d5] px-2 py-1 text-[10px] font-black text-[#163300]">Team {group.teamNumber}</span> : null}
            <span className={cn(
              'rounded-full px-2 py-1 text-[10px] font-black',
              group.status === 'complete' ? 'bg-white text-[#163300]' : 'bg-amber-100 text-amber-800',
            )}>{statusCopy(group)}</span>
          </div>
          <h3 className="mt-2 truncate text-sm font-black text-[#0e0f0c]">{group.displayName}</h3>
        </div>
        {onAddPair && group.status === 'complete' ? (
          <button
            type="button"
            onClick={() => onAddPair(group)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#163300] px-3 py-2 text-xs font-black text-[#9fe870] transition hover:bg-[#244f00]"
          >
            <Layers2 className="size-3.5" />
            Add pair
          </button>
        ) : null}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {(['a5', 'a8'] as const).map((slot) => (
          <ExampleSlotCard
            key={slot}
                actionLabel={actionLabel}
                addedUrls={addedUrls}
                busy={busy}
            group={group}
            mode={mode}
            onAction={onAction}
            onPreview={onPreview}
            selectedFilename={selectedFilename}
            slot={slot}
          />
        ))}
      </div>
    </article>
  )
}

function ExampleSlotCard({
  actionLabel,
  addedUrls = [],
  busy = false,
  group,
  mode,
  onAction,
  onPreview,
  selectedFilename,
  slot,
}: ExampleLibraryProps & { group: ExampleGroup; slot: ExampleSlot }) {
  const sources = group.sources[slot]
  return (
    <div className="rounded-[15px] border border-[rgba(14,15,12,0.08)] bg-white p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full bg-[#e2f6d5] px-2 py-1 text-[10px] font-black text-[#163300]">{slot.toUpperCase()}</span>
        <span className="truncate text-[10px] font-semibold text-[#6b6f69]">
          {sources.length === 0 ? 'Not available' : `${sources.length} file${sources.length === 1 ? '' : 's'}`}
        </span>
      </div>
      {sources.length === 0 ? (
        <p className="mt-2 text-xs font-semibold text-amber-800">This version has not been matched.</p>
      ) : (
        <div className="mt-2 space-y-1.5">
          {sources.map((source, index) => {
            const url = sourceUrl(group, slot, source)
            const isAdded = addedUrls.includes(url)
            const isSelected = selectedFilename === source.filename
            return (
              <div key={`${source.fileId}-${index}`} className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#454745]" title={source.filename}>
                  {sources.length > 1 ? `Variant ${index + 1} · ` : ''}{source.filename}
                </span>
                <button
                  type="button"
                  onClick={() => onPreview(url, `${group.displayName} · ${slot.toUpperCase()}`)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-black text-[#454745] transition hover:bg-[#f2fde8] hover:text-[#163300]"
                >
                  <Eye className="size-3" />
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => onAction(source, group)}
                  disabled={busy || (mode === 'shelf' ? isAdded : isSelected)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black transition disabled:cursor-default',
                    isAdded || isSelected ? 'bg-[#163300] text-[#9fe870]' : 'bg-[#e2f6d5] text-[#163300] hover:bg-[#9fe870]',
                  )}
                >
                  {mode === 'shelf' && !isAdded ? <Plus className="size-3" /> : null}
                  {isAdded || isSelected ? 'Added' : actionLabel}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
