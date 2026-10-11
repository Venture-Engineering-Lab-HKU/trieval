'use client'

import Link from 'next/link'
import { AlertTriangle, ArrowLeft, Calendar, CheckCircle2, Clock3, Code2, Database, Download, ExternalLink, File, FileCode2, FileText, FlaskConical, Gauge, HardDrive, Search, ShieldAlert, X } from 'lucide-react'

import type { ResearchArtifact, ResearchArtifactLink, ResearchDetailResponse, ResearchRun } from '@/lib/research/types'
import { cn } from '@/lib/utils'
import { InlineLoader } from '@/components/layout/page-loader'

import { AdminOperationsEmptyState, AdminOperationsHero, AdminOperationsPanel, AdminOperationsShell, AdminOperationsStats } from '@/components/admin/admin-operations'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableCaption, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ResearchStatusBadge, formatResearchBytes, formatResearchDate, researchStatusClasses, researchStatusLabel } from '@/components/research/research-presentation'

import type { DetailTab, useResearchDetail } from '@/lib/research/client/use-research-detail'

const TABS: Array<{ id: DetailTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'runs', label: 'Runs & parameters' },
  { id: 'artifacts', label: 'Artifacts' },
  { id: 'provenance', label: 'Provenance' },
]

function JsonBlock({ value, emptyLabel = 'No structured data published.' }: { value: unknown; emptyLabel?: string }) {
  const serialized = JSON.stringify(value, null, 2)
  if (!serialized || serialized === '{}') {
    return <p className="rounded-[var(--radius-control)] bg-muted/40 px-4 py-3 text-sm font-semibold text-muted-foreground">{emptyLabel}</p>
  }
  const limit = 60_000
  const truncated = serialized.length > limit
  return (
    <div>
      <pre className="max-h-[520px] overflow-auto rounded-[var(--radius-control)] bg-primary p-4 text-xs font-medium leading-5 text-primary-foreground">
        {truncated ? `${serialized.slice(0, limit)}\n… browser preview truncated` : serialized}
      </pre>
      {truncated ? <p className="mt-2 text-xs font-bold text-muted-foreground">Download the source artifact for the complete payload.</p> : null}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string | number | null }) {
  return (
    <dl className="rounded-[var(--radius-control)] bg-muted/40 px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-semibold">{value ?? '—'}</dd>
    </dl>
  )
}

function runStatusClasses(status: ResearchRun['status']) {
  if (status === 'complete') return 'border-border bg-success-surface text-success'
  if (status === 'partial') return 'border-border bg-warning/20 text-warning-foreground'
  if (status === 'failed' || status === 'invalidated') return 'border-border bg-danger-surface text-destructive'
  return 'border-border bg-muted text-muted-foreground'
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

export function ResearchDetailScreen({ data, error, setError, tab, setTab, artifactQuery, setArtifactQuery, preview, setPreview, filteredArtifacts, openPreview, downloadArtifact }: ReturnType<typeof useResearchDetail> & { data: ResearchDetailResponse }) {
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
        'rounded-[var(--radius-panel)] border px-5 py-4',
        cautionStatus ? researchStatusClasses(experiment.status) : 'border-border bg-success-surface text-success',
      )}>
        <div className="flex items-start gap-3">
          {cautionStatus ? <AlertTriangle className="mt-0.5 size-5 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-5 shrink-0" />}
          <div>
            <div className="font-semibold">{researchStatusLabel(experiment.status)}</div>
            <p className="mt-1 text-sm font-semibold leading-6">
              {experiment.status === 'complete'
                ? 'The activity is recorded as complete. Its stated scope and provenance still govern interpretation.'
                : 'This status is part of the scientific record. Review the limitation and provenance before using the result.'}
            </p>
          </div>
        </div>
      </section>

      <div className="flex overflow-x-auto rounded-[var(--radius-control)] border border-border bg-card p-1.5">
        {TABS.map((item) => (
          <Button variant="ghost" size="sm"
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
            className={["inline-block h-auto min-w-0 whitespace-normal", cn(
              'shrink-0 rounded-[var(--radius-control)] px-5 py-2.5 text-sm font-semibold transition',
              tab === item.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-success-surface hover:text-foreground',
            )].join(" ")}
          >
            {item.label}
            {item.id === 'runs' ? ` (${runs.length})` : ''}
            {item.id === 'artifacts' ? ` (${artifacts.length})` : ''}
          </Button>
        ))}
      </div>

      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-danger-surface px-4 py-3 text-sm font-bold text-destructive">
          <span>{error}</span>
          <Button variant="ghost" size="sm" className="inline-block h-auto min-w-0 whitespace-normal" type="button" onClick={() => setError('')} aria-label="Dismiss error"><X className="size-4" /></Button>
        </div>
      ) : null}

      {tab === 'overview' ? (
        <div className="grid min-w-0 gap-5 xl:grid-cols-2">
          <AdminOperationsPanel className="space-y-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Research design</p>
              <h2 className="mt-2 text-2xl font-semibold">What was tested</h2>
              <p className="mt-3 text-sm font-semibold leading-7 text-muted-foreground">{experiment.design}</p>
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Metric label="Model / provider" value={experiment.model_summary} />
              <Metric label="Sample" value={experiment.sample_summary} />
              <Metric label="Era" value={experiment.era} />
              <Metric label="Completion" value={`${completion}%`} />
            </div>
            <div>
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>Planned versus completed</span>
                <span>{experiment.completed_units.toLocaleString()} / {experiment.planned_units.toLocaleString()}</span>
              </div>
              <div role="progressbar" aria-label="Experiment completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, completion)} aria-valuetext={`${experiment.completed_units} of ${experiment.planned_units} units`} className="mt-2 h-3 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${completion}%` }} />
              </div>
            </div>
          </AdminOperationsPanel>

          <div className="space-y-5">
            <AdminOperationsPanel className="border-border bg-success-surface">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-success"><Gauge className="size-4" />Key result</div>
              <p className="mt-4 text-xl font-semibold leading-8 text-success">{experiment.key_result}</p>
            </AdminOperationsPanel>
            <AdminOperationsPanel className="border-border bg-warning/20">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-warning-foreground"><ShieldAlert className="size-4" />Material limitation</div>
              <p className="mt-4 text-base font-semibold leading-7 text-warning-foreground">{experiment.limitations}</p>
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
                    <h2 className="text-xl font-semibold">{run.label}</h2>
                    <Badge variant="outline" className={cn('font-semibold', runStatusClasses(run.status))}>{run.status}</Badge>
                  </div>
                  <p className="mt-2 break-all font-mono text-xs font-semibold text-muted-foreground">{run.source_run_key}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {run.provider ? <Badge variant="outline">{run.provider}</Badge> : null}
                  {run.model ? <Badge variant="outline">{run.model}</Badge> : null}
                </div>
              </div>
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-6">
                <Metric label="Planned" value={run.planned_units} />
                <Metric label="Completed" value={run.completed_units} />
                <Metric label="Failed" value={run.failed_units} />
                <Metric label="Runtime" value={run.runtime_ms ? `${(run.runtime_ms / 1000).toFixed(1)}s` : null} />
                <Metric label="Cost" value={run.cost_usd !== null ? `$${Number(run.cost_usd).toFixed(4)}` : null} />
                <Metric label="Finished" value={formatResearchDate(run.completed_at)} />
              </div>
              {run.error_summary ? <p className="rounded-[var(--radius-control)] bg-danger-surface px-4 py-3 text-sm font-bold text-destructive">{run.error_summary}</p> : null}
              <div className="grid min-w-0 gap-4 2xl:grid-cols-2">
                <details className="rounded-[var(--radius-control)] border border-border p-4">
                  <summary className="cursor-pointer text-sm font-semibold">Parameters</summary>
                  <div className="mt-4"><JsonBlock value={run.parameters} /></div>
                </details>
                <details className="rounded-[var(--radius-control)] border border-border p-4">
                  <summary className="cursor-pointer text-sm font-semibold">Metrics and summary</summary>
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
                <h2 className="text-2xl font-semibold">Experiment artifacts</h2>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">Plans, evidence, code, reports, and datasets linked by repository provenance.</p>
              </div>
              <div className="relative w-full md:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input aria-label="Filter experiment artifacts" value={artifactQuery} onChange={(event) => setArtifactQuery(event.target.value)} placeholder="Filter artifacts" className="rounded-[var(--radius-control)] pl-10" />
              </div>
            </div>
            {filteredArtifacts.length === 0 ? (
              <AdminOperationsEmptyState title="No matching artifacts" description="Clear the artifact search to see every linked file." />
            ) : (
              <Table scrollLabel="Experiment artifact inventory">
                <TableCaption>Artifacts linked to this experiment; checksums identify the published files.</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">File</TableHead>
                    <TableHead scope="col">Role</TableHead>
                    <TableHead scope="col">Type</TableHead>
                    <TableHead scope="col">Size</TableHead>
                    <TableHead scope="col">Checksum</TableHead>
                    <TableHead scope="col">Access</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredArtifacts.map((link) => {
                    const artifact = link.artifact
                    return (
                      <TableRow key={`${link.role}:${artifact.artifact_id}`}>
                        <TableCell className="min-w-0 whitespace-normal">
                          <div className="flex items-start gap-3">
                            <div className="grid min-w-0 size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-muted/40 text-muted-foreground"><ArtifactIcon artifact={artifact} /></div>
                            <div>
                              <div className="font-semibold">{artifact.filename}</div>
                              <div className="mt-1 break-all font-mono text-[11px] font-semibold leading-4 text-muted-foreground">{artifact.repo_path}</div>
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
                            ) : <Badge variant="outline" className="bg-muted text-muted-foreground">Indexed only</Badge>}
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
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Artifact preview</p>
                  <h2 className="mt-1 text-xl font-semibold">{preview.artifact.filename}</h2>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setPreview(null)} aria-label="Close preview"><X className="size-5" /></Button>
              </div>
              {preview.error ? <p className="rounded-[var(--radius-control)] bg-danger-surface px-4 py-3 text-sm font-bold text-destructive">{preview.error}</p> : null}
              {preview.signed.previewKind === 'pdf' ? (
                <iframe title={preview.artifact.filename} src={preview.signed.url} className="h-[760px] w-full rounded-[var(--radius-control)] border border-border" />
              ) : null}
              {preview.signed.previewKind === 'html' ? (
                <iframe title={preview.artifact.filename} src={preview.signed.url} sandbox="" className="h-[760px] w-full rounded-[var(--radius-control)] border border-border" />
              ) : null}
              {preview.signed.previewKind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview.signed.url} alt={preview.artifact.filename} className="max-h-[760px] w-full rounded-[var(--radius-control)] bg-muted/40 object-contain" />
              ) : null}
              {preview.loadingText ? <div className="grid min-w-0 min-h-48 place-items-center rounded-[var(--radius-control)] bg-muted/40"><InlineLoader label="Loading artifact preview" /></div> : null}
              {preview.text !== null ? (
                <pre className="max-h-[760px] overflow-auto whitespace-pre-wrap rounded-[var(--radius-control)] bg-primary p-5 text-xs font-medium leading-5 text-primary-foreground">{preview.text}</pre>
              ) : null}
            </AdminOperationsPanel>
          ) : null}
        </div>
      ) : null}

      {tab === 'provenance' ? (
        <div className="grid min-w-0 gap-5 xl:grid-cols-2">
          <AdminOperationsPanel className="space-y-5">
            <div className="flex items-center gap-2"><Code2 className="size-5" /><h2 className="text-2xl font-semibold">Repository provenance</h2></div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pipeline</p>
              <code className="mt-2 block break-all rounded-[var(--radius-control)] bg-muted/40 p-4 text-xs font-bold leading-5">{experiment.pipeline_repo_path}</code>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Evidence</p>
              <code className="mt-2 block break-all rounded-[var(--radius-control)] bg-muted/40 p-4 text-xs font-bold leading-5">{experiment.evidence_repo_path}</code>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Catalog record</p>
              <div className="mt-2"><JsonBlock value={experiment.catalog_record} /></div>
            </div>
          </AdminOperationsPanel>

          <AdminOperationsPanel className="space-y-4">
            <div className="flex items-center gap-2"><HardDrive className="size-5" /><h2 className="text-2xl font-semibold">Publication snapshot</h2></div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Metric label="Git commit" value={experiment.source_commit_sha.slice(0, 12)} />
              <Metric label="Published" value={formatResearchDate(publication?.completed_at)} />
              <Metric label="Catalog SHA-256" value={experiment.catalog_sha256.slice(0, 12)} />
              <Metric label="Inventory SHA-256" value={publication?.inventory_sha256.slice(0, 12) || null} />
              <Metric label="Snapshot artifacts" value={publication?.artifact_count ?? null} />
              <Metric label="Uploaded this run" value={publication?.uploaded_artifact_count ?? null} />
            </div>
            <div className="rounded-[var(--radius-control)] border border-border p-4">
              <div className="flex items-center gap-2 text-sm font-semibold"><Clock3 className="size-4" />Snapshot boundary</div>
              <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
                This page is a published projection of the repository at the recorded commit. It is not a live view of uncommitted research files.
              </p>
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="flex items-center gap-3 rounded-[var(--radius-control)] bg-muted/40 p-4"><Calendar className="size-5" /><div><div className="text-xs font-semibold uppercase text-muted-foreground">Source date</div><div className="mt-1 font-semibold">{formatResearchDate(publication?.source_generated_at)}</div></div></div>
              <div className="flex items-center gap-3 rounded-[var(--radius-control)] bg-muted/40 p-4"><FlaskConical className="size-5" /><div><div className="text-xs font-semibold uppercase text-muted-foreground">Publication ID</div><div className="mt-1 font-mono text-xs font-semibold">{publication?.publication_id.slice(0, 12) || '—'}</div></div></div>
            </div>
          </AdminOperationsPanel>
        </div>
      ) : null}
    </AdminOperationsShell>
  )
}
