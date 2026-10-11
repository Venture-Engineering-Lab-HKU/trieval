'use client'

import type { ReactNode } from 'react'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ContentState } from '@/components/layout/content-state'
import { SectionHeading } from '@/components/layout/section-heading'
import { formatJudgeDisplayName, formatJudgeSubtitle } from '@/lib/evaluation/judge-utils'
import { getAuthoringMode } from '@/lib/evaluation/judge-editor-draft'
import type { JudgeLibraryStats } from '@/lib/evaluation/judge-editor-contracts'
import type { Judge } from '@/lib/types'
import { AdminOperationsHero, AdminOperationsPanel, AdminOperationsShell, AdminOperationsSplitLayout, AdminOperationsStats } from '../admin-operations'

export function JudgeLibraryScreen({ judges, filteredJudges, selectedJudge, selectedJudgeId, stats, search, readState,
  onSearchChange, onSelectJudge, onCreateJudge, onEditJudge, onRetry, editorDialog,
}: {
  judges: Judge[]
  filteredJudges: Judge[]
  selectedJudge: Judge | null
  selectedJudgeId: string | null
  stats: JudgeLibraryStats
  search: string
  readState: 'loading' | 'ready' | 'unavailable'
  onSearchChange: (value: string) => void
  onSelectJudge: (judge: Judge) => void
  onCreateJudge: () => void
  onEditJudge: (judge: Judge) => void
  onRetry: () => void
  editorDialog?: ReactNode
}) {
  const ready = readState === 'ready'
  const value = (count: number) => ready ? count : readState === 'loading' ? 'Loading' : 'Unavailable'
  return <AdminOperationsShell>
    <AdminOperationsHero eyebrow="Admin judge library" title="Judges" description="Review, search, and edit reviewer personas from one shared library."
      actions={<Button type="button" onClick={onCreateJudge} disabled={!ready}><Plus aria-hidden="true" className="size-4" />New judge</Button>}>
      <AdminOperationsStats columnsClassName="grid-cols-2 sm:grid-cols-5" items={[
        { label: 'Judges', value: value(stats.total) }, { label: 'Default pool', value: value(stats.defaultPoolCount), tone: 'success' },
        { label: 'Legacy', value: value(stats.legacyCount), tone: 'warning' }, { label: 'Tracks', value: value(stats.trackCount) },
        { label: 'Avg workload', value: value(stats.avgWorkload) },
      ]} />
      <div className="mt-5 max-w-xl"><Field label="Search judges" hint="Search judge ID, name, role, firm, expertise or personality.">
        {control => <div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input {...control} type="search" value={search} onChange={event => onSearchChange(event.target.value)} placeholder="Search the judge library…" className="pl-10" /></div>}
      </Field></div>
    </AdminOperationsHero>
    <div className="@container min-w-0">
      <AdminOperationsSplitLayout columnsClassName="@6xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]"
        sidebar={<AdminOperationsPanel>
          <SectionHeading title="Library" description={ready ? `${filteredJudges.length} visible / ${judges.length} total` : 'Judge library read status'} />
          {readState === 'loading' ? <ContentState kind="loading" description="Loading judge library…" className="mt-5" />
            : readState === 'unavailable' ? <ContentState kind="unavailable" title="Judge library unavailable" className="mt-5"
              description="The library could not be loaded. Retry before creating or saving a persona. Any open editor draft is retained."
              action={<Button type="button" variant="outline" onClick={onRetry}>Retry judges</Button>} />
              : filteredJudges.length === 0 ? <ContentState kind={judges.length === 0 ? 'empty' : 'no-matches'} className="mt-5"
                title={judges.length === 0 ? 'No judges yet' : 'No judges match this search'} description="Try another search term or create a new reviewer persona." />
                : <div role="group" aria-label="Select a judge persona" className="mt-5 grid min-w-0 gap-3 @xl:grid-cols-2 @6xl:grid-cols-1">
                  {filteredJudges.map(judge => {
                    const selected = judge.judge_id === selectedJudgeId
                    const tracks = judge.comparison_tracks?.length ? judge.comparison_tracks : ['Others']
                    return <Button key={judge.judge_id} type="button" variant="outline" aria-pressed={selected}
                      onClick={() => onSelectJudge(judge)} className={`h-auto w-full flex-col items-stretch whitespace-normal break-words p-4 text-left ${selected ? 'border-primary bg-success-surface text-success hover:bg-success-surface' : 'bg-muted/40'}`}>
                      <span className="flex min-w-0 flex-wrap items-start justify-between gap-2"><span className="min-w-0 font-semibold">{formatJudgeDisplayName(judge)}</span><Badge variant="outline">{getAuthoringMode(judge) === 'prompt' ? 'Advanced' : 'Profile'}</Badge></span>
                      <span className="mt-1 text-xs font-normal">{judge.judge_id}</span>
                      <span className="mt-3 text-sm font-normal">{formatJudgeSubtitle(judge) || judge.expertise || 'No role details set'}</span>
                      <span className="mt-3 flex flex-wrap gap-2">{judge.is_default_pool ? <Badge variant="outline">Default</Badge> : null}
                        {judge.persona_type === 'legacy' ? <Badge variant="outline">Legacy</Badge> : null}
                        {tracks.slice(0, 3).map(track => <Badge key={track} variant="outline">{track}</Badge>)}
                        {tracks.length > 3 ? <Badge variant="outline">+{tracks.length - 3}</Badge> : null}
                      </span>
                    </Button>
                  })}
                </div>}
        </AdminOperationsPanel>}
        detail={<AdminOperationsPanel className="@container">
          {selectedJudge ? <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap gap-2"><Badge variant="outline">{selectedJudge.judge_id}</Badge><Badge variant="secondary">{getAuthoringMode(selectedJudge) === 'prompt' ? 'Advanced instructions' : 'Profile builder'}</Badge></div>
            <SectionHeading title={formatJudgeDisplayName(selectedJudge)} description={formatJudgeSubtitle(selectedJudge) || 'No title or firm set'}
              actions={<Button type="button" variant="outline" disabled={!ready} onClick={() => onEditJudge(selectedJudge)}>Edit judge</Button>} />
            <AdminOperationsStats columnsClassName="grid-cols-2 @2xl:grid-cols-5" items={[
              { label: 'Workload', value: selectedJudge.current_workload || 0 }, { label: 'Default', value: selectedJudge.is_default_pool ? 'Yes' : 'No' },
              { label: 'Years VC', value: selectedJudge.years_in_vc || '-' }, { label: 'Strictness', value: selectedJudge.traits?.strictness ?? 3 },
              { label: 'Risk', value: selectedJudge.traits?.risk_tolerance ?? 3 },
            ]} />
            <div className="grid min-w-0 gap-5 @3xl:grid-cols-2">
              <div className="min-w-0 space-y-5"><InfoPanel title="Expertise" value={selectedJudge.expertise || 'No expertise set.'} />
                <InfoPanel title="Personality" value={selectedJudge.personality || 'No personality set.'} /><InfoPanel title="Investment strategy" value={selectedJudge.investment_strategy || 'No investment strategy set.'} /></div>
              <div className="min-w-0 space-y-5">
                <section className="min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4"><SectionHeading level={3} title="Track fit" />
                  <div className="mt-3 flex flex-wrap gap-2">{(selectedJudge.comparison_tracks?.length ? selectedJudge.comparison_tracks : ['Others']).map(track => <Badge key={track} variant="outline">{track}</Badge>)}</div></section>
                <section className="min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4"><SectionHeading level={3} title="Behavior profile" />
                  <dl className="mt-3 space-y-4"><TraitBar label="Strictness" value={selectedJudge.traits?.strictness ?? 3} /><TraitBar label="Risk tolerance" value={selectedJudge.traits?.risk_tolerance ?? 3} /><TraitBar label="Experience" value={selectedJudge.traits?.experience_level ?? 3} /></dl>
                </section>
                <InfoPanel title="Industry focus" value={Array.isArray(selectedJudge.traits?.industry_focus) && selectedJudge.traits.industry_focus.length > 0 ? selectedJudge.traits.industry_focus.join(', ') : 'No focused industries set.'} />
              </div>
            </div>
          </div> : <ContentState kind={ready ? 'empty' : readState} level={2} title={ready ? 'No judge selected' : 'Judge details pending'} description={ready ? 'Select a judge from the library or create a new persona.' : 'Judge details will be available after the library loads successfully.'} />}
        </AdminOperationsPanel>} />
    </div>
    {editorDialog}
  </AdminOperationsShell>
}

function InfoPanel({ title, value }: { title: string; value: string }) {
  return <section className="min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4"><SectionHeading level={3} title={title} /><p className="mt-3 break-words text-sm leading-6">{value}</p></section>
}

function TraitBar({ label, value }: { label: string; value: number }) {
  const normalized = Math.max(1, Math.min(5, Number(value) || 3))
  const width = `${(normalized / 5) * 100}%`
  return <div><div className="flex flex-wrap justify-between gap-2 text-sm"><dt>{label}</dt><dd>{normalized}/5</dd></div>
    <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-success" style={{ width }} /></div></div>
}
