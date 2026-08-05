'use client'

import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileStack,
  FlaskConical,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import type { ResearchListResponse, ResearchStatus } from '@/lib/research/types'
import { PageLoader } from '@/components/layout/page-loader'
import {
  AnalyticsChartPanel,
  AnalyticsHero,
  AnalyticsMetricCard,
  AnalyticsMetricGrid,
  AnalyticsPageShell,
  AnalyticsUnavailableState,
  analyticsTooltipStyle,
} from '@/components/analytics/analytics-shell'
import { AdminOperationsEmptyState, AdminOperationsPanel } from '@/components/admin/admin-operations'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  RESEARCH_STATUS_COLORS,
  ResearchStatusBadge,
  formatResearchDate,
  researchStatusLabel,
  shortResearchEra,
} from '@/components/research/research-presentation'

const ALL_FILTER = '__all__'

type Filters = {
  status: string
  study: string
  activityType: string
}

const DEFAULT_FILTERS: Filters = {
  status: ALL_FILTER,
  study: ALL_FILTER,
  activityType: ALL_FILTER,
}

function progressWidth(planned: number, completed: number) {
  if (planned <= 0) return 0
  return Math.min(100, Math.max(0, (completed / planned) * 100))
}

export function ExperimentsDashboard() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [data, setData] = useState<ResearchListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!authorized) return
    let active = true
    const load = async () => {
      setLoading(true)
      setError('')
      const params = new URLSearchParams({ limit: '200' })
      if (deferredQuery.trim()) params.set('q', deferredQuery.trim())
      if (filters.status !== ALL_FILTER) params.set('status', filters.status)
      if (filters.study !== ALL_FILTER) params.set('study', filters.study)
      if (filters.activityType !== ALL_FILTER) params.set('activity_type', filters.activityType)
      try {
        const response = await authFetch(`/api/admin/experiments?${params.toString()}`)
        const payload = await response.json().catch(() => null)
        if (!response.ok) throw new Error(payload?.error || 'Could not load experiments')
        if (active) setData(payload as ResearchListResponse)
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load experiments')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [authorized, deferredQuery, filters])

  const chartData = useMemo(() => (data?.summary.byEra ?? []).map((item) => ({
    era: shortResearchEra(item.era),
    complete: item.byStatus.complete,
    complete_with_caveats: item.byStatus.complete_with_caveats,
    partial: item.byStatus.partial,
    planned: item.byStatus.planned,
    blocked: item.byStatus.blocked,
    invalidated: item.byStatus.invalidated,
  })), [data?.summary.byEra])

  const unresolved = data
    ? data.summary.byStatus.planned + data.summary.byStatus.partial + data.summary.byStatus.blocked
    : 0
  const filtersActive = Boolean(
    query.trim() ||
    filters.status !== ALL_FILTER ||
    filters.study !== ALL_FILTER ||
    filters.activityType !== ALL_FILTER,
  )

  const clearFilters = () => {
    setQuery('')
    setFilters(DEFAULT_FILTERS)
  }

  if (checking) return <PageLoader label="Opening experiment library" />
  if (!authorized) return null
  if (loading && !data) return <PageLoader label="Loading research catalog" />
  if (error && !data) {
    return <AnalyticsUnavailableState title="Experiment library unavailable" description={error} />
  }
  if (!data) return null

  const publication = data.publication
  const shortCommit = publication?.source_commit_sha.slice(0, 8) || 'Not published'

  return (
    <AnalyticsPageShell>
      <AnalyticsHero
        eyebrow={(
          <div className="inline-flex items-center gap-2 rounded-full bg-[#e2f6d5] px-3 py-1 text-xs font-black text-[#163300]">
            <FlaskConical className="size-3.5" />
            Research registry
          </div>
        )}
        title="Experiment library"
        description="A searchable, provenance-backed view of every recovered Trieval research activity, including incomplete and invalidated work."
        actions={(
          <div className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3 text-right">
            <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Published snapshot</div>
            <div className="mt-1 font-mono text-sm font-black text-[#0e0f0c]">{shortCommit}</div>
            <div className="mt-1 text-xs font-bold text-[#454745]">
              {formatResearchDate(publication?.completed_at || publication?.source_generated_at)}
            </div>
          </div>
        )}
      >
        <AnalyticsMetricGrid columnsClassName="sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          <AnalyticsMetricCard label="Activities" value={String(data.total)} detail="Canonical records" icon={<Database className="size-4" />} />
          <AnalyticsMetricCard label="Complete" value={String(data.summary.byStatus.complete)} detail="Without material caveats" icon={<CheckCircle2 className="size-4" />} />
          <AnalyticsMetricCard label="With caveats" value={String(data.summary.byStatus.complete_with_caveats)} detail="Structurally complete" icon={<AlertTriangle className="size-4" />} />
          <AnalyticsMetricCard label="Unresolved" value={String(unresolved)} detail="Planned, partial, or blocked" icon={<Activity className="size-4" />} />
          <AnalyticsMetricCard label="Invalidated" value={String(data.summary.byStatus.invalidated)} detail="Retained for traceability" icon={<ShieldAlert className="size-4" />} />
          <AnalyticsMetricCard label="Artifacts" value={data.summary.artifactCount.toLocaleString()} detail={`${data.summary.runCount} structured runs`} icon={<FileStack className="size-4" />} />
        </AnalyticsMetricGrid>
      </AnalyticsHero>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.7fr)]">
        <AnalyticsChartPanel
          title="Research activity by era and evidence status"
          subtitle="Activity counts from the current published catalog; caveated and invalidated records remain distinct."
        >
          <div className="h-[360px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ top: 8, right: 18, bottom: 8, left: 24 }}>
                <CartesianGrid stroke="rgba(14,15,12,0.08)" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700 }} />
                <YAxis type="category" dataKey="era" width={138} tick={{ fontSize: 11, fontWeight: 800 }} />
                <Tooltip
                  contentStyle={analyticsTooltipStyle}
                  formatter={(value, name) => [Number(value), researchStatusLabel(String(name) as ResearchStatus)]}
                />
                <Legend formatter={(value) => researchStatusLabel(value as ResearchStatus)} wrapperStyle={{ fontSize: 11, fontWeight: 800 }} />
                {(['complete', 'complete_with_caveats', 'partial', 'planned', 'blocked', 'invalidated'] as ResearchStatus[]).map((status) => (
                  <Bar key={status} dataKey={status} stackId="status" fill={RESEARCH_STATUS_COLORS[status]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AnalyticsChartPanel>

        <AdminOperationsPanel className="flex flex-col justify-between bg-[#0e0f0c] text-white">
          <div>
            <div className="grid size-12 place-items-center rounded-full bg-[#fff4c7] text-[#5a4700]">
              <ShieldAlert className="size-6" />
            </div>
            <p className="mt-5 text-xs font-black uppercase tracking-[0.16em] text-white/55">Evidence guardrail</p>
            <h2 className="mt-2 text-3xl font-black leading-tight">Completeness is not validity.</h2>
            <p className="mt-4 text-sm font-semibold leading-6 text-white/70">
              Failed, partial, blocked, and invalidated activities stay visible so an output cannot quietly become a finding.
            </p>
          </div>
          <div className="mt-8 space-y-3 border-t border-white/15 pt-5 text-sm font-bold text-white/70">
            <div className="flex justify-between gap-4"><span>Structured runs</span><span className="font-mono text-white">{data.summary.runCount}</span></div>
            <div className="flex justify-between gap-4"><span>Experiment links</span><span className="font-mono text-white">{data.summary.linkedArtifactCount}</span></div>
            <div className="flex justify-between gap-4"><span>Catalog checksum</span><span className="font-mono text-white">{publication?.catalog_sha256.slice(0, 10) || '—'}</span></div>
          </div>
        </AdminOperationsPanel>
      </div>

      <AdminOperationsPanel className="space-y-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h2 className="text-2xl font-black">All experiments</h2>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              {data.filteredTotal === data.total ? `${data.total} activities` : `${data.filteredTotal} of ${data.total} activities`}
            </p>
          </div>
          {filtersActive ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="size-4" />
              Clear filters
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 lg:grid-cols-[minmax(260px,1.4fr)_repeat(3,minmax(180px,0.7fr))]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search ID, question, result, or model"
              className="h-11 rounded-[16px] pl-10 font-semibold"
            />
          </div>
          <Select value={filters.status} onValueChange={(status) => setFilters((current) => ({ ...current, status }))}>
            <SelectTrigger className="h-11 rounded-[16px] font-semibold"><SelectValue placeholder="All statuses" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTER}>All statuses</SelectItem>
              {(Object.keys(data.summary.byStatus) as ResearchStatus[]).map((status) => (
                <SelectItem key={status} value={status}>{researchStatusLabel(status)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filters.study} onValueChange={(study) => setFilters((current) => ({ ...current, study }))}>
            <SelectTrigger className="h-11 rounded-[16px] font-semibold"><SelectValue placeholder="All studies" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTER}>All studies</SelectItem>
              {data.facets.studies.map((study) => <SelectItem key={study} value={study}>{study}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.activityType} onValueChange={(activityType) => setFilters((current) => ({ ...current, activityType }))}>
            <SelectTrigger className="h-11 rounded-[16px] font-semibold"><SelectValue placeholder="All activity types" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTER}>All activity types</SelectItem>
              {data.facets.activityTypes.map((activityType) => (
                <SelectItem key={activityType} value={activityType}>{activityType.replaceAll('_', ' ')}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {error ? <p className="rounded-[16px] bg-[#ffe2e2] px-4 py-3 text-sm font-bold text-[#741d1d]">{error}</p> : null}

        {data.experiments.length === 0 ? (
          <AdminOperationsEmptyState
            title="No experiments match"
            description="Try a broader search or clear one of the evidence filters."
            action={<Button variant="outline" onClick={clearFilters}>Clear filters</Button>}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Experiment</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Study</TableHead>
                <TableHead>Model / provider</TableHead>
                <TableHead>Completion</TableHead>
                <TableHead>Result</TableHead>
                <TableHead aria-label="Open" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.experiments.map((experiment) => {
                const width = progressWidth(experiment.planned_units, experiment.completed_units)
                return (
                  <TableRow key={experiment.experiment_id}>
                    <TableCell className="min-w-[250px] whitespace-normal">
                      <Link href={`/admin/experiments/${encodeURIComponent(experiment.experiment_id)}`} className="group block">
                        <div className="font-mono text-xs font-black text-[#454745]">{experiment.experiment_id} · {formatResearchDate(experiment.occurred_on)}</div>
                        <div className="mt-1 font-black leading-5 group-hover:text-[#163300]">{experiment.name}</div>
                        <div className="mt-1 text-xs font-semibold text-[#454745]">{experiment.activity_type.replaceAll('_', ' ')}</div>
                      </Link>
                    </TableCell>
                    <TableCell><ResearchStatusBadge status={experiment.status} /></TableCell>
                    <TableCell className="font-bold">{experiment.study_slug}</TableCell>
                    <TableCell className="max-w-[260px] whitespace-normal text-xs font-semibold leading-5 text-[#454745]">{experiment.model_summary}</TableCell>
                    <TableCell className="min-w-[150px]">
                      <div className="flex items-center justify-between gap-2 text-xs font-black">
                        <span>{experiment.completed_units.toLocaleString()}</span>
                        <span className="text-[#454745]">/ {experiment.planned_units.toLocaleString()}</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e8ebe6]">
                        <div className="h-full rounded-full bg-[#79c84a]" style={{ width: `${width}%` }} />
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[360px] whitespace-normal text-sm font-semibold leading-5 text-[#454745]">{experiment.key_result}</TableCell>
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

