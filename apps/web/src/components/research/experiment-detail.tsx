'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock3,
  Code2,
  Database,
  Download,
  ExternalLink,
  File,
  FileCode2,
  FileText,
  FlaskConical,
  Gauge,
  HardDrive,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import type {
  ResearchArtifact,
  ResearchArtifactLink,
  ResearchDetailResponse,
  ResearchRun,
} from '@/lib/research/types'
import { cn } from '@/lib/utils'
import { InlineLoader, PageLoader } from '@/components/layout/page-loader'
import { AnalyticsUnavailableState } from '@/components/analytics/analytics-shell'
import {
  AdminOperationsEmptyState,
  AdminOperationsHero,
  AdminOperationsPanel,
  AdminOperationsShell,
  AdminOperationsStats,
} from '@/components/admin/admin-operations'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  ResearchStatusBadge,
  formatResearchBytes,
  formatResearchDate,
  researchStatusClasses,
  researchStatusLabel,
} from '@/components/research/research-presentation'

type DetailTab = 'overview' | 'runs' | 'artifacts' | 'provenance'

type SignedArtifact = {
  url: string
  expiresIn: number
  filename: string
  mimeType: string
  previewKind: ResearchArtifact['preview_kind']
}

type PreviewState = {
  artifact: ResearchArtifact
  signed: SignedArtifact
  text: string | null
  loadingText: boolean
  error: string | null
}

const TABS: Array<{ id: DetailTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'runs', label: 'Runs & parameters' },
  { id: 'artifacts', label: 'Artifacts' },
  { id: 'provenance', label: 'Provenance' },
]

function JsonBlock({ value, emptyLabel = 'No structured data published.' }: { value: unknown; emptyLabel?: string }) {
  const serialized = JSON.stringify(value, null, 2)
  if (!serialized || serialized === '{}') {
    return <p className="rounded-[16px] bg-[#fbfcf8] px-4 py-3 text-sm font-semibold text-[#454745]">{emptyLabel}</p>
  }
  const limit = 60_000
  const truncated = serialized.length > limit
  return (
    <div>
      <pre className="max-h-[520px] overflow-auto rounded-[18px] bg-[#0e0f0c] p-4 text-xs font-medium leading-5 text-[#d9f7c5]">
        {truncated ? `${serialized.slice(0, limit)}\n… browser preview truncated` : serialized}
      </pre>
      {truncated ? <p className="mt-2 text-xs font-bold text-[#454745]">Download the source artifact for the complete payload.</p> : null}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string | number | null }) {
  return (
    <div className="rounded-[16px] bg-[#fbfcf8] px-4 py-3">
      <div className="text-xs font-black uppercase tracking-wide text-[#454745]">{label}</div>
      <div className="mt-1 font-black">{value ?? '—'}</div>
    </div>
  )
}

function runStatusClasses(status: ResearchRun['status']) {
  if (status === 'complete') return 'border-[#b6df9c] bg-[#e2f6d5] text-[#163300]'
  if (status === 'partial') return 'border-[#efb982] bg-[#ffe8d2] text-[#713909]'
  if (status === 'failed' || status === 'invalidated') return 'border-[#e9aaaa] bg-[#ffe2e2] text-[#741d1d]'
  return 'border-[#cfd3cd] bg-[#eef0ec] text-[#454745]'
}

function ArtifactIcon({ artifact }: { artifact: ResearchArtifact }) {
  if (artifact.preview_kind === 'pdf') return <FileText className="size-5" />
  if (artifact.preview_kind === 'html' || artifact.preview_kind === 'json' || artifact.preview_kind === 'text') return <FileCode2 className="size-5" />
  if (artifact.preview_kind === 'table') return <Database className="size-5" />
  return <File className="size-5" />
}

function artifactCanPreview(artifact: ResearchArtifact) {
  return Boolean(artifact.storage_path && artifact.preview_kind !== 'unavailable' && artifact.preview_kind !== 'download')
}

function artifactRoleLabel(role: ResearchArtifactLink['role']) {
  return role.charAt(0).toUpperCase() + role.slice(1)
}

export function ExperimentDetail({ experimentId }: { experimentId: string }) {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [data, setData] = useState<ResearchDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<DetailTab>('overview')
  const [artifactQuery, setArtifactQuery] = useState('')
  const [preview, setPreview] = useState<PreviewState | null>(null)

  useEffect(() => {
    if (!authorized) return
    let active = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const response = await authFetch(`/api/admin/experiments/${encodeURIComponent(experimentId)}`)
        const payload = await response.json().catch(() => null)
        if (!response.ok) throw new Error(payload?.error || 'Could not load experiment')
        if (active) setData(payload as ResearchDetailResponse)
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load experiment')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [authorized, experimentId])

  const filteredArtifacts = useMemo(() => {
    const normalized = artifactQuery.trim().toLowerCase()
    if (!normalized) return data?.artifacts ?? []
    return (data?.artifacts ?? []).filter((link) => [
      link.artifact.filename,
      link.artifact.repo_path,
      link.artifact.classification,
      link.role,
    ].join(' ').toLowerCase().includes(normalized))
  }, [artifactQuery, data?.artifacts])

  const signArtifact = async (artifact: ResearchArtifact, download = false) => {
    const suffix = download ? '?download=1' : ''
    const response = await authFetch(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}/artifacts/${encodeURIComponent(artifact.artifact_id)}${suffix}`,
      { cache: 'no-store' },
    )
    const payload = await response.json().catch(() => null)
    if (!response.ok) throw new Error(payload?.error || 'Could not open artifact')
    return payload as SignedArtifact
  }

  const openPreview = async (artifact: ResearchArtifact) => {
    setPreview(null)
    try {
      const signed = await signArtifact(artifact)
      const textPreview = ['json', 'table', 'markdown', 'text'].includes(signed.previewKind)
      setPreview({ artifact, signed, text: null, loadingText: textPreview, error: null })
      if (!textPreview) return
      try {
        const response = await fetch(signed.url)
        if (!response.ok) throw new Error(`Artifact request failed with ${response.status}`)
        let text = await response.text()
        if (signed.previewKind === 'json') {
          try { text = JSON.stringify(JSON.parse(text), null, 2) } catch { /* JSONL and malformed legacy JSON stay as text. */ }
        }
        setPreview((current) => current ? { ...current, text, loadingText: false } : null)
      } catch (previewError) {
        setPreview((current) => current ? {
          ...current,
          loadingText: false,
          error: previewError instanceof Error ? previewError.message : 'Could not load text preview',
        } : null)
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not open artifact')
    }
  }

  const downloadArtifact = async (artifact: ResearchArtifact) => {
    try {
      const signed = await signArtifact(artifact, true)
      const anchor = document.createElement('a')
      anchor.href = signed.url
      anchor.download = signed.filename
      anchor.rel = 'noopener noreferrer'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not download artifact')
    }
  }

  if (checking) return <PageLoader label="Opening experiment" />
  if (!authorized) return null
  if (loading && !data) return <PageLoader label="Loading experiment evidence" />
  if (error && !data) return <AnalyticsUnavailableState title="Experiment unavailable" description={error} />
  if (!data) return null

  const { experiment, runs, artifacts, publication } = data
  const completion = experiment.planned_units > 0
    ? Math.min(100, Math.round((experiment.completed_units / experiment.planned_units) * 100))
    : 0
  const cautionStatus = experiment.status !== 'complete'

  return (
    <AdminOperationsShell maxWidthClassName="max-w-[1760px]">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/admin/experiments"><ArrowLeft className="size-4" />Experiment library</Link>
        </Button>
      </div>

      <AdminOperationsHero
        eyebrow={`${experiment.study_slug} · ${experiment.activity_type.replaceAll('_', ' ')}`}
        title={experiment.name}
        description={experiment.question}
        actions={<ResearchStatusBadge status={experiment.status} className="px-4 py-2 text-sm" />}
      >
        <AdminOperationsStats
          columnsClassName="sm:grid-cols-2 xl:grid-cols-5"
          items={[
            { label: 'Experiment ID', value: <span className="font-mono">{experiment.experiment_id}</span> },
            { label: 'Date', value: formatResearchDate(experiment.occurred_on) },
            { label: 'Planned', value: experiment.planned_units.toLocaleString() },
            { label: 'Completed', value: experiment.completed_units.toLocaleString(), tone: experiment.completed_units >= experiment.planned_units ? 'success' : 'warning' },
            { label: 'Structured runs', value: runs.length },
          ]}
        />
      </AdminOperationsHero>

      <section className={cn(
        'rounded-[24px] border px-5 py-4',
        cautionStatus ? researchStatusClasses(experiment.status) : 'border-[#b6df9c] bg-[#e2f6d5] text-[#163300]',
      )}>
        <div className="flex items-start gap-3">
          {cautionStatus ? <AlertTriangle className="mt-0.5 size-5 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-5 shrink-0" />}
          <div>
            <div className="font-black">{researchStatusLabel(experiment.status)}</div>
            <p className="mt-1 text-sm font-semibold leading-6">
              {experiment.status === 'complete'
                ? 'The activity is recorded as complete. Its stated scope and provenance still govern interpretation.'
                : 'This status is part of the scientific record. Review the limitation and provenance before using the result.'}
            </p>
          </div>
        </div>
      </section>

      <div className="flex overflow-x-auto rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-white p-1.5">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              'shrink-0 rounded-[14px] px-5 py-2.5 text-sm font-black transition',
              tab === item.id ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]',
            )}
          >
            {item.label}
            {item.id === 'runs' ? ` (${runs.length})` : ''}
            {item.id === 'artifacts' ? ` (${artifacts.length})` : ''}
          </button>
        ))}
      </div>

      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-[18px] bg-[#ffe2e2] px-4 py-3 text-sm font-bold text-[#741d1d]">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error"><X className="size-4" /></button>
        </div>
      ) : null}

      {tab === 'overview' ? (
        <div className="grid gap-5 xl:grid-cols-2">
          <AdminOperationsPanel className="space-y-5">
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-[#454745]">Research design</p>
              <h2 className="mt-2 text-2xl font-black">What was tested</h2>
              <p className="mt-3 text-sm font-semibold leading-7 text-[#454745]">{experiment.design}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Metric label="Model / provider" value={experiment.model_summary} />
              <Metric label="Sample" value={experiment.sample_summary} />
              <Metric label="Era" value={experiment.era} />
              <Metric label="Completion" value={`${completion}%`} />
            </div>
            <div>
              <div className="flex items-center justify-between text-xs font-black uppercase tracking-wide text-[#454745]">
                <span>Planned versus completed</span>
                <span>{experiment.completed_units.toLocaleString()} / {experiment.planned_units.toLocaleString()}</span>
              </div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-[#e8ebe6]">
                <div className="h-full rounded-full bg-[#79c84a]" style={{ width: `${completion}%` }} />
              </div>
            </div>
          </AdminOperationsPanel>

          <div className="space-y-5">
            <AdminOperationsPanel className="border-[#b6df9c] bg-[#e2f6d5]">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-[#163300]"><Gauge className="size-4" />Key result</div>
              <p className="mt-4 text-xl font-black leading-8 text-[#163300]">{experiment.key_result}</p>
            </AdminOperationsPanel>
            <AdminOperationsPanel className="border-[#ead16b] bg-[#fff4c7]">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-[#5a4700]"><ShieldAlert className="size-4" />Material limitation</div>
              <p className="mt-4 text-base font-black leading-7 text-[#5a4700]">{experiment.limitations}</p>
            </AdminOperationsPanel>
          </div>
        </div>
      ) : null}

      {tab === 'runs' ? (
        <div className="space-y-4">
          {runs.length === 0 ? (
            <AdminOperationsPanel>
              <AdminOperationsEmptyState
                title="No structured run manifest"
                description="The catalog record is available, and the artifact tab may still contain plans, summaries, or raw results."
              />
            </AdminOperationsPanel>
          ) : runs.map((run) => (
            <AdminOperationsPanel key={run.run_id} className="space-y-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-black">{run.label}</h2>
                    <Badge variant="outline" className={cn('font-black', runStatusClasses(run.status))}>{run.status}</Badge>
                  </div>
                  <p className="mt-2 break-all font-mono text-xs font-semibold text-[#454745]">{run.source_run_key}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {run.provider ? <Badge variant="outline">{run.provider}</Badge> : null}
                  {run.model ? <Badge variant="outline">{run.model}</Badge> : null}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
                <Metric label="Planned" value={run.planned_units} />
                <Metric label="Completed" value={run.completed_units} />
                <Metric label="Failed" value={run.failed_units} />
                <Metric label="Runtime" value={run.runtime_ms ? `${(run.runtime_ms / 1000).toFixed(1)}s` : null} />
                <Metric label="Cost" value={run.cost_usd !== null ? `$${Number(run.cost_usd).toFixed(4)}` : null} />
                <Metric label="Finished" value={formatResearchDate(run.completed_at)} />
              </div>
              {run.error_summary ? <p className="rounded-[16px] bg-[#ffe2e2] px-4 py-3 text-sm font-bold text-[#741d1d]">{run.error_summary}</p> : null}
              <div className="grid gap-4 2xl:grid-cols-2">
                <details className="rounded-[18px] border border-[rgba(14,15,12,0.10)] p-4">
                  <summary className="cursor-pointer text-sm font-black">Parameters</summary>
                  <div className="mt-4"><JsonBlock value={run.parameters} /></div>
                </details>
                <details className="rounded-[18px] border border-[rgba(14,15,12,0.10)] p-4">
                  <summary className="cursor-pointer text-sm font-black">Metrics and summary</summary>
                  <div className="mt-4"><JsonBlock value={run.metrics} /></div>
                </details>
              </div>
            </AdminOperationsPanel>
          ))}
        </div>
      ) : null}

      {tab === 'artifacts' ? (
        <div className="space-y-5">
          <AdminOperationsPanel className="space-y-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div>
                <h2 className="text-2xl font-black">Experiment artifacts</h2>
                <p className="mt-1 text-sm font-semibold text-[#454745]">Plans, evidence, code, reports, and datasets linked by repository provenance.</p>
              </div>
              <div className="relative w-full md:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
                <Input value={artifactQuery} onChange={(event) => setArtifactQuery(event.target.value)} placeholder="Filter artifacts" className="rounded-[16px] pl-10" />
              </div>
            </div>
            {filteredArtifacts.length === 0 ? (
              <AdminOperationsEmptyState title="No matching artifacts" description="Clear the artifact search to see every linked file." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>File</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>Checksum</TableHead>
                    <TableHead>Access</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredArtifacts.map((link) => {
                    const artifact = link.artifact
                    return (
                      <TableRow key={`${link.role}:${artifact.artifact_id}`}>
                        <TableCell className="min-w-[320px] whitespace-normal">
                          <div className="flex items-start gap-3">
                            <div className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-[#fbfcf8] text-[#454745]"><ArtifactIcon artifact={artifact} /></div>
                            <div>
                              <div className="font-black">{artifact.filename}</div>
                              <div className="mt-1 break-all font-mono text-[11px] font-semibold leading-4 text-[#454745]">{artifact.repo_path}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell><Badge variant="outline">{artifactRoleLabel(link.role)}</Badge></TableCell>
                        <TableCell className="font-bold">{artifact.extension || artifact.classification}</TableCell>
                        <TableCell className="font-mono text-xs font-bold">{formatResearchBytes(artifact.size_bytes)}</TableCell>
                        <TableCell className="font-mono text-xs font-bold">{artifact.sha256.slice(0, 10)}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {artifactCanPreview(artifact) ? (
                              <Button size="sm" variant="outline" onClick={() => void openPreview(artifact)}><ExternalLink className="size-3.5" />Preview</Button>
                            ) : null}
                            {artifact.storage_path ? (
                              <Button size="icon-sm" variant="ghost" onClick={() => void downloadArtifact(artifact)} aria-label={`Download ${artifact.filename}`}><Download className="size-4" /></Button>
                            ) : <Badge variant="outline" className="bg-[#eef0ec] text-[#454745]">Indexed only</Badge>}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </AdminOperationsPanel>

          {preview ? (
            <AdminOperationsPanel className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-black uppercase tracking-wide text-[#454745]">Artifact preview</p>
                  <h2 className="mt-1 text-xl font-black">{preview.artifact.filename}</h2>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setPreview(null)} aria-label="Close preview"><X className="size-5" /></Button>
              </div>
              {preview.error ? <p className="rounded-[16px] bg-[#ffe2e2] px-4 py-3 text-sm font-bold text-[#741d1d]">{preview.error}</p> : null}
              {preview.signed.previewKind === 'pdf' ? (
                <iframe title={preview.artifact.filename} src={preview.signed.url} className="h-[760px] w-full rounded-[18px] border border-[rgba(14,15,12,0.10)]" />
              ) : null}
              {preview.signed.previewKind === 'html' ? (
                <iframe title={preview.artifact.filename} src={preview.signed.url} sandbox="" className="h-[760px] w-full rounded-[18px] border border-[rgba(14,15,12,0.10)]" />
              ) : null}
              {preview.signed.previewKind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview.signed.url} alt={preview.artifact.filename} className="max-h-[760px] w-full rounded-[18px] bg-[#fbfcf8] object-contain" />
              ) : null}
              {preview.loadingText ? <div className="grid min-h-48 place-items-center rounded-[18px] bg-[#fbfcf8]"><InlineLoader label="Loading artifact preview" /></div> : null}
              {preview.text !== null ? (
                <pre className="max-h-[760px] overflow-auto whitespace-pre-wrap rounded-[18px] bg-[#0e0f0c] p-5 text-xs font-medium leading-5 text-[#f4f6f1]">{preview.text}</pre>
              ) : null}
            </AdminOperationsPanel>
          ) : null}
        </div>
      ) : null}

      {tab === 'provenance' ? (
        <div className="grid gap-5 xl:grid-cols-2">
          <AdminOperationsPanel className="space-y-5">
            <div className="flex items-center gap-2"><Code2 className="size-5" /><h2 className="text-2xl font-black">Repository provenance</h2></div>
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-[#454745]">Pipeline</p>
              <code className="mt-2 block break-all rounded-[16px] bg-[#fbfcf8] p-4 text-xs font-bold leading-5">{experiment.pipeline_repo_path}</code>
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-[#454745]">Evidence</p>
              <code className="mt-2 block break-all rounded-[16px] bg-[#fbfcf8] p-4 text-xs font-bold leading-5">{experiment.evidence_repo_path}</code>
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-[#454745]">Catalog record</p>
              <div className="mt-2"><JsonBlock value={experiment.catalog_record} /></div>
            </div>
          </AdminOperationsPanel>

          <AdminOperationsPanel className="space-y-4">
            <div className="flex items-center gap-2"><HardDrive className="size-5" /><h2 className="text-2xl font-black">Publication snapshot</h2></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Metric label="Git commit" value={experiment.source_commit_sha.slice(0, 12)} />
              <Metric label="Published" value={formatResearchDate(publication?.completed_at)} />
              <Metric label="Catalog SHA-256" value={experiment.catalog_sha256.slice(0, 12)} />
              <Metric label="Inventory SHA-256" value={publication?.inventory_sha256.slice(0, 12) || null} />
              <Metric label="Snapshot artifacts" value={publication?.artifact_count ?? null} />
              <Metric label="Uploaded this run" value={publication?.uploaded_artifact_count ?? null} />
            </div>
            <div className="rounded-[18px] border border-[rgba(14,15,12,0.10)] p-4">
              <div className="flex items-center gap-2 text-sm font-black"><Clock3 className="size-4" />Snapshot boundary</div>
              <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
                This page is a published projection of the repository at the recorded commit. It is not a live view of uncommitted research files.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center gap-3 rounded-[16px] bg-[#fbfcf8] p-4"><Calendar className="size-5" /><div><div className="text-xs font-black uppercase text-[#454745]">Source date</div><div className="mt-1 font-black">{formatResearchDate(publication?.source_generated_at)}</div></div></div>
              <div className="flex items-center gap-3 rounded-[16px] bg-[#fbfcf8] p-4"><FlaskConical className="size-5" /><div><div className="text-xs font-black uppercase text-[#454745]">Publication ID</div><div className="mt-1 font-mono text-xs font-black">{publication?.publication_id.slice(0, 12) || '—'}</div></div></div>
            </div>
          </AdminOperationsPanel>
        </div>
      ) : null}
    </AdminOperationsShell>
  )
}
