'use client'

import Link from 'next/link'
import { Activity, AlertTriangle, ArrowRight, CheckCircle2, Database, FileStack, FlaskConical, Search, ShieldAlert, X } from 'lucide-react'

import type { ResearchListResponse, ResearchStatus } from '@/lib/research/types'

import { AnalyticsChartPanel, AnalyticsHero, AnalyticsMetricCard, AnalyticsMetricGrid, AnalyticsPageShell } from '@/components/analytics/analytics-shell'
import { AdminOperationsEmptyState, AdminOperationsPanel } from '@/components/admin/admin-operations'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableCaption, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DeferredChart } from '@/components/ui/deferred-chart'
import { RESEARCH_STATUS_COLORS, ResearchStatusBadge, formatResearchDate, researchStatusLabel, shortResearchEra } from '@/components/research/research-presentation'

import type { useResearchCatalog } from '@/lib/research/client/use-research-catalog'
import { ALL_FILTER } from '@/lib/research/catalog-contracts'

const loadEraPlot = () => import('./research-era-plot').then(module => ({ default: module.ResearchEraPlot }))

function progressWidth(planned: number, completed: number) {
  if (planned <= 0) return 0
  return Math.min(100, Math.max(0, (completed / planned) * 100))
}

export function ResearchCatalogScreen({ data, query, setQuery, filters, setFilters, filtersActive, clearFilters, error }: ReturnType<typeof useResearchCatalog> & { data: ResearchListResponse }) {
  const chartData = (data?.summary.byEra ?? []).map((item) => ({
    era: shortResearchEra(item.era),
    complete: item.byStatus.complete,
    complete_with_caveats: item.byStatus.complete_with_caveats,
    partial: item.byStatus.partial,
    planned: item.byStatus.planned,
    blocked: item.byStatus.blocked,
    invalidated: item.byStatus.invalidated,
  }))

  const unresolved = data
    ? data.summary.byStatus.planned + data.summary.byStatus.partial + data.summary.byStatus.blocked
    : 0
  const publication = data.publication
  const shortCommit = publication?.source_commit_sha.slice(0, 8) || 'Not published'

  return (
    <AnalyticsPageShell>
      <AnalyticsHero
        eyebrow={(
          <div className="inline-flex items-center gap-2 rounded-full bg-success-surface px-3 py-1 text-xs font-semibold text-success">
            <FlaskConical className="size-3.5" />
            Research registry
          </div>
        )}
        title="Experiment library"
        description="A searchable, provenance-backed view of every recovered Trieval research activity, including incomplete and invalidated work."
        actions={(
          <div className="rounded-[var(--radius-control)] border border-border bg-muted/40 px-4 py-3 text-right">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Published snapshot</div>
            <div className="mt-1 font-mono text-sm font-semibold text-foreground">{shortCommit}</div>
            <div className="mt-1 text-xs font-bold text-muted-foreground">
              {formatResearchDate(publication?.completed_at || publication?.source_generated_at)}
            </div>
          </div>
        )}
      >
        <p className="text-sm text-muted-foreground">Summary counts cover the published catalog, not just the filtered rows below.</p>
        <AnalyticsMetricGrid columnsClassName="sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          <AnalyticsMetricCard label="Activities" value={String(data.total)} detail="Canonical records" icon={<Database className="size-4" />} />
          <AnalyticsMetricCard label="Complete" value={String(data.summary.byStatus.complete)} detail="Without material caveats" icon={<CheckCircle2 className="size-4" />} />
          <AnalyticsMetricCard label="With caveats" value={String(data.summary.byStatus.complete_with_caveats)} detail="Structurally complete" icon={<AlertTriangle className="size-4" />} />
          <AnalyticsMetricCard label="Unresolved" value={String(unresolved)} detail="Planned, partial, or blocked" icon={<Activity className="size-4" />} />
          <AnalyticsMetricCard label="Invalidated" value={String(data.summary.byStatus.invalidated)} detail="Retained for traceability" icon={<ShieldAlert className="size-4" />} />
          <AnalyticsMetricCard label="Artifacts" value={data.summary.artifactCount.toLocaleString()} detail={`${data.summary.runCount} structured runs`} icon={<FileStack className="size-4" />} />
        </AnalyticsMetricGrid>
      </AnalyticsHero>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,0.7fr)]">
        <AnalyticsChartPanel
          title="Research activity by era and evidence status"
          subtitle="Activity counts from the current published catalog; caveated and invalidated records remain distinct."
        >
          <DeferredChart load={loadEraPlot} chartProps={{ data: chartData }} label="Research activity by era" className="h-[360px]" />
          <details className="mt-4 min-w-0">
            <summary className="cursor-pointer text-sm font-semibold">View activity counts as a table</summary>
            <Table scrollLabel="Research activity counts by era">
              <TableCaption>Published catalog counts by era; independent of the directory filters.</TableCaption>
              <TableHeader><TableRow>
                <TableHead scope="col">Era</TableHead>
                {Object.keys(RESEARCH_STATUS_COLORS).map(status => <TableHead key={status} scope="col">{researchStatusLabel(status as ResearchStatus)}</TableHead>)}
              </TableRow></TableHeader>
              <TableBody>{data.summary.byEra.map(row => <TableRow key={row.era}>
                <TableHead scope="row" className="whitespace-normal">{row.era}</TableHead>
                {Object.keys(RESEARCH_STATUS_COLORS).map(status => <TableCell key={status}>{row.byStatus[status as ResearchStatus]}</TableCell>)}
              </TableRow>)}</TableBody>
            </Table>
          </details>
        </AnalyticsChartPanel>

        <AdminOperationsPanel className="flex flex-col justify-between bg-primary text-primary-foreground">
          <div>
            <div className="grid min-w-0 size-12 place-items-center rounded-full bg-warning/20 text-warning-foreground">
              <ShieldAlert className="size-6" />
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-primary-foreground/55">Evidence guardrail</p>
            <h2 className="mt-2 text-3xl font-semibold leading-tight">Completeness is not validity.</h2>
            <p className="mt-4 text-sm font-semibold leading-6 text-primary-foreground/70">
              Failed, partial, blocked, and invalidated activities stay visible so an output cannot quietly become a finding.
            </p>
          </div>
          <div className="mt-8 space-y-3 border-t border-primary-foreground/15 pt-5 text-sm font-bold text-primary-foreground/70">
            <div className="flex justify-between gap-4"><span>Structured runs</span><span className="font-mono text-primary-foreground">{data.summary.runCount}</span></div>
            <div className="flex justify-between gap-4"><span>Experiment links</span><span className="font-mono text-primary-foreground">{data.summary.linkedArtifactCount}</span></div>
            <div className="flex justify-between gap-4"><span>Catalog checksum</span><span className="font-mono text-primary-foreground">{publication?.catalog_sha256.slice(0, 10) || '—'}</span></div>
          </div>
        </AdminOperationsPanel>
      </div>

      <AdminOperationsPanel className="space-y-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h2 className="text-2xl font-semibold">All experiments</h2>
            <p className="mt-1 text-sm font-semibold text-muted-foreground">
              {data.filteredTotal} matching activities of {data.total} in the published catalog. Showing {data.experiments.length} returned rows (limit {data.limit}).
            </p>
          </div>
          {filtersActive ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="size-4" />
              Clear filters
            </Button>
          ) : null}
        </div>

        <div className="grid min-w-0 gap-3 @5xl:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.7fr))]">
          <Field label="Search experiments">
            {control => <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input {...control} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search ID, question, result, or model" className="pl-10" />
            </div>}
          </Field>
          <Field label="Evidence status">
            {control => <NativeSelect {...control} value={filters.status} onChange={event => setFilters(current => ({ ...current, status: event.target.value }))}>
              <option value={ALL_FILTER}>All statuses</option>
              {(Object.keys(data.summary.byStatus) as ResearchStatus[]).map(status => <option key={status} value={status}>{researchStatusLabel(status)}</option>)}
            </NativeSelect>}
          </Field>
          <Field label="Study">
            {control => <NativeSelect {...control} value={filters.study} onChange={event => setFilters(current => ({ ...current, study: event.target.value }))}>
              <option value={ALL_FILTER}>All studies</option>
              {data.facets.studies.map(study => <option key={study} value={study}>{study}</option>)}
            </NativeSelect>}
          </Field>
          <Field label="Activity type">
            {control => <NativeSelect {...control} value={filters.activityType} onChange={event => setFilters(current => ({ ...current, activityType: event.target.value }))}>
              <option value={ALL_FILTER}>All activity types</option>
              {data.facets.activityTypes.map(activityType => <option key={activityType} value={activityType}>{activityType.replaceAll('_', ' ')}</option>)}
            </NativeSelect>}
          </Field>
        </div>

        {error ? <p className="rounded-[var(--radius-control)] bg-danger-surface px-4 py-3 text-sm font-bold text-destructive">{error}</p> : null}

        {data.experiments.length === 0 ? (
          <AdminOperationsEmptyState
            title="No experiments match"
            description="Try a broader search or clear one of the evidence filters."
            action={<Button variant="outline" onClick={clearFilters}>Clear filters</Button>}
          />
        ) : (
          <Table scrollLabel="Experiment directory">
            <TableCaption>Returned experiment records. Summary and chart counts describe the full published catalog.</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Experiment</TableHead>
                <TableHead scope="col">Status</TableHead>
                <TableHead scope="col">Study</TableHead>
                <TableHead scope="col">Model / provider</TableHead>
                <TableHead scope="col">Completion</TableHead>
                <TableHead scope="col">Result</TableHead>
                <TableHead scope="col" aria-label="Open" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.experiments.map((experiment) => {
                const width = progressWidth(experiment.planned_units, experiment.completed_units)
                return (
                  <TableRow key={experiment.experiment_id}>
                    <TableHead scope="row" className="inline-block h-auto min-w-0 whitespace-normal p-2">
                      <Link href={`/admin/experiments/${encodeURIComponent(experiment.experiment_id)}`} className="group block">
                        <div className="font-mono text-xs font-semibold text-muted-foreground">{experiment.experiment_id} · {formatResearchDate(experiment.occurred_on)}</div>
                        <div className="mt-1 font-semibold leading-5 group-hover:text-success">{experiment.name}</div>
                        <div className="mt-1 text-xs font-semibold text-muted-foreground">{experiment.activity_type.replaceAll('_', ' ')}</div>
                      </Link>
                    </TableHead>
                    <TableCell><ResearchStatusBadge status={experiment.status} /></TableCell>
                    <TableCell className="font-bold">{experiment.study_slug}</TableCell>
                    <TableCell className="max-w-[260px] whitespace-normal text-xs font-semibold leading-5 text-muted-foreground">{experiment.model_summary}</TableCell>
                    <TableCell className="min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span>{experiment.completed_units.toLocaleString()}</span>
                        <span className="text-muted-foreground">/ {experiment.planned_units.toLocaleString()}</span>
                      </div>
                      <div role="progressbar" aria-label={`Completion for ${experiment.experiment_id}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={width} aria-valuetext={`${experiment.completed_units} of ${experiment.planned_units} units`} className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${width}%` }} />
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[360px] whitespace-normal text-sm font-semibold leading-5 text-muted-foreground">{experiment.key_result}</TableCell>
                    <TableCell>
                      <Button asChild variant="ghost" size="icon-sm" aria-label={`Open ${experiment.experiment_id}`}>
                        <Link href={`/admin/experiments/${encodeURIComponent(experiment.experiment_id)}`}><ArrowRight className="size-4" /></Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </AdminOperationsPanel>
    </AnalyticsPageShell>
  )
}
