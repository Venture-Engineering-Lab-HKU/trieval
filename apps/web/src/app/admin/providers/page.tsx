'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, CloudCog, Pause, Play, RefreshCw, ShieldCheck, Unplug, Wifi } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { authFetch } from '@/lib/api-client'
import { providerLabel } from '@/lib/provider-control-plane'
import type { Provider } from '@trieval/provider-contracts'
import {
  AdminOperationsHero,
  AdminOperationsSection,
  AdminOperationsShell,
  AdminOperationsStats,
} from '@/components/admin/admin-operations'

type Connection = {
  connection_id: string
  provider: Provider
  display_name: string
  auth_mode: string
  status: string
  account_label: string | null
  plan_label: string | null
  default_model: string | null
  allowed_models: string[]
  enabled: boolean
  last_verified_at: string | null
  last_error_code: string | null
  last_error_message: string | null
}

type Worker = {
  worker_id: string
  worker_name: string
  hostname: string | null
  version: string | null
  status: string
  supported_providers: Provider[]
  last_heartbeat_at: string | null
  active_job_count: number
}

type Job = {
  provider_job_id: string
  provider: Provider
  model_requested: string | null
  model_resolved: string | null
  status: string
  error_code: string | null
  created_at: string
  completed_at: string | null
}

type DashboardPayload = {
  connections: Connection[]
  workers: Worker[]
  runtime: { global_kill_switch: boolean; maintenance_message: string | null }
}

type LoginChallenge = {
  provider: Provider
  display_url: string | null
  display_code: string | null
  expires_at: string | null
  instructions: string | null
}

function statusTone(status: string) {
  if (status === 'ready' || status === 'healthy' || status === 'succeeded') return 'secondary' as const
  if (status === 'error' || status === 'failed' || status === 'offline') return 'destructive' as const
  return 'outline' as const
}

function statusIcon(status: string) {
  if (status === 'ready' || status === 'healthy') return <CheckCircle2 className="size-4" />
  if (status === 'error' || status === 'failed' || status === 'offline') return <CircleAlert className="size-4" />
  return <Wifi className="size-4" />
}

export default function ProviderControlPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [payload, setPayload] = useState<DashboardPayload | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [instruction, setInstruction] = useState<string | null>(null)
  const [loginChallenge, setLoginChallenge] = useState<LoginChallenge | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [providerResponse, jobsResponse] = await Promise.all([
        authFetch('/api/admin/providers', { cache: 'no-store' }),
        authFetch('/api/admin/provider-jobs?limit=20', { cache: 'no-store' }),
      ])
      if (!providerResponse.ok) throw new Error('Could not load provider connections')
      const nextPayload = await providerResponse.json() as DashboardPayload
      setPayload(nextPayload)
      if (jobsResponse.ok) setJobs((await jobsResponse.json()).jobs || [])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load provider control')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authorized) void load()
  }, [authorized, load])

  const action = async (key: string, url: string, init?: RequestInit) => {
    setBusy(key)
    try {
      const response = await authFetch(url, init)
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Provider operation failed')
      if (result.session?.provider_metadata?.instructions) setInstruction(result.session.provider_metadata.instructions)
      if (result.session?.display_url || result.session?.display_code) {
        setLoginChallenge({
          provider: result.session.provider,
          display_url: result.session.display_url || null,
          display_code: result.session.display_code || null,
          expires_at: result.session.expires_at || null,
          instructions: result.session.provider_metadata?.instructions || null,
        })
      }
      toast.success('Provider state updated')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Provider operation failed')
    } finally {
      setBusy(null)
    }
  }

  if (checking) return <PageLoader label="Opening provider control" />
  if (!authorized) return null

  const connections = payload?.connections || []
  const readyCount = connections.filter((item) => item.status === 'ready').length
  const activeJobs = (payload?.workers || []).reduce((sum, worker) => sum + Number(worker.active_job_count || 0), 0)

  return (
    <AdminOperationsShell>
      <AdminOperationsHero
        eyebrow="Platform operations"
        title="Provider control"
        description="Connect and operate the server-side AI providers used by hosted evaluations. Credentials stay on the Linux worker."
        actions={
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
            Refresh
          </Button>
        }
      >
        <AdminOperationsStats
          items={[
            { label: 'Providers ready', value: `${readyCount}/${connections.length}`, tone: readyCount > 0 ? 'success' : 'warning' },
            { label: 'Workers online', value: (payload?.workers || []).filter((worker) => worker.status === 'healthy').length, tone: 'success' },
            { label: 'Active provider jobs', value: activeJobs },
            { label: 'Global execution', value: payload?.runtime.global_kill_switch ? 'Paused' : 'Enabled', tone: payload?.runtime.global_kill_switch ? 'warning' : 'success' },
          ]}
        />
      </AdminOperationsHero>

      {instruction ? (
        <section className="rounded-[24px] border border-[#f0dda0] bg-[#fff7d6] p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#5a4700]">Authentication instruction</p>
              <p className="mt-2 text-sm font-semibold text-[#5a4700]">{instruction}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setInstruction(null)}>Dismiss</Button>
          </div>
        </section>
      ) : null}

      {loginChallenge ? (
        <section className="rounded-[24px] border border-[#b9d9ff] bg-[#eef6ff] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#164a7a]">{providerLabel(loginChallenge.provider)} login challenge</p>
              <p className="mt-2 text-sm font-semibold text-[#164a7a]">{loginChallenge.instructions || 'Complete the provider login, then verify the connection.'}</p>
              {loginChallenge.display_url ? <a className="mt-3 inline-block text-sm font-black underline" href={loginChallenge.display_url} target="_blank" rel="noreferrer">Open verification page</a> : null}
              {loginChallenge.expires_at ? <p className="mt-2 text-xs font-semibold text-[#4a6b88]">Expires {new Date(loginChallenge.expires_at).toLocaleString()}</p> : null}
            </div>
            {loginChallenge.display_code ? <div className="rounded-2xl border border-[#b9d9ff] bg-white px-5 py-4 text-center"><p className="text-xs font-black uppercase tracking-wider text-[#4a6b88]">Code</p><p className="mt-1 font-mono text-2xl font-black tracking-[0.18em] text-[#164a7a]">{loginChallenge.display_code}</p></div> : null}
            <Button variant="ghost" size="sm" onClick={() => setLoginChallenge(null)}>Dismiss</Button>
          </div>
        </section>
      ) : null}

      <AdminOperationsSection
        title="Connections"
        description="Each card represents one server-side provider account. Connect provisions the worker; Verify checks the real Linux runtime."
        actions={
          <Button
            variant={payload?.runtime.global_kill_switch ? 'default' : 'outline'}
            size="sm"
            onClick={() => void action('runtime', '/api/admin/providers/runtime', {
              method: 'POST',
              body: JSON.stringify({ global_kill_switch: !payload?.runtime.global_kill_switch }),
            })}
            disabled={busy === 'runtime'}
          >
            {payload?.runtime.global_kill_switch ? <Play className="size-4" /> : <Pause className="size-4" />}
            {payload?.runtime.global_kill_switch ? 'Resume all' : 'Pause all'}
          </Button>
        }
      >
        <div className="grid gap-4 xl:grid-cols-2">
          {connections.map((connection) => {
            const isBusy = busy === connection.provider
            return (
              <article key={connection.connection_id} className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="grid size-11 place-items-center rounded-2xl bg-[#e2f6d5] text-[#163300]"><CloudCog className="size-5" /></div>
                    <div>
                      <h3 className="text-xl font-black">{providerLabel(connection.provider)}</h3>
                      <p className="text-sm font-semibold text-[#71756f]">{connection.auth_mode}</p>
                    </div>
                  </div>
                  <Badge variant={statusTone(connection.status)}>{statusIcon(connection.status)} {connection.status}</Badge>
                </div>
                <div className="mt-5 grid gap-2 text-sm">
                  <div className="flex justify-between gap-4"><span className="font-semibold text-[#71756f]">Account</span><span className="font-black">{connection.account_label || 'Not connected'}</span></div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="font-semibold text-[#71756f]" htmlFor={`default-model-${connection.provider}`}>Default model</label>
                    <select
                      id={`default-model-${connection.provider}`}
                      value={connection.default_model || ''}
                      onChange={(event) => void action(connection.provider, `/api/admin/providers/${connection.provider}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ default_model: event.target.value }),
                      })}
                      disabled={isBusy || connection.allowed_models.length === 0}
                      className="min-w-48 rounded-xl border border-[#d9ded5] bg-white px-3 py-2 text-right text-sm font-black text-[#20231f] outline-none transition focus:border-[#6e9f52] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {!connection.default_model ? <option value="">Select a model</option> : null}
                      {connection.allowed_models.map((model) => <option key={model} value={model}>{model}</option>)}
                    </select>
                  </div>
                  <div className="flex justify-between gap-4"><span className="font-semibold text-[#71756f]">Reasoning effort</span><span className="font-black">Medium</span></div>
                  <div className="flex justify-between gap-4"><span className="font-semibold text-[#71756f]">Last verified</span><span className="font-black">{connection.last_verified_at ? new Date(connection.last_verified_at).toLocaleString() : 'Never'}</span></div>
                </div>
                {connection.last_error_message ? <p className="mt-4 rounded-xl bg-[#feeceb] p-3 text-sm font-semibold text-[#8a211c]">{connection.last_error_message}</p> : null}
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void action(connection.provider, `/api/admin/providers/${connection.provider}/connect`, { method: 'POST', body: '{}' })} disabled={isBusy}>
                    <ShieldCheck className="size-4" /> Connect
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void action(connection.provider, `/api/admin/providers/${connection.provider}/verify`, { method: 'POST', body: '{}' })} disabled={isBusy}>
                    <Wifi className="size-4" /> Verify
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void action(connection.provider, '/api/admin/provider-jobs', { method: 'POST', body: JSON.stringify({ provider: connection.provider }) })} disabled={isBusy || connection.status !== 'ready'}>
                    <Play className="size-4" /> Run test
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void action(connection.provider, `/api/admin/providers/${connection.provider}/pause`, { method: 'POST', body: JSON.stringify({ paused: connection.status !== 'paused' }) })} disabled={isBusy}>
                    {connection.status === 'paused' ? <Play className="size-4" /> : <Unplug className="size-4" />}
                    {connection.status === 'paused' ? 'Resume' : 'Pause'}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      </AdminOperationsSection>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <AdminOperationsSection title="Worker health" description="The worker polls the durable queue and is the only process that launches provider CLIs.">
          <div className="space-y-3">
            {(payload?.workers || []).length === 0 ? <p className="text-sm font-semibold text-[#71756f]">No worker has registered yet. Start the Linux worker with its Supabase service credentials.</p> : null}
            {(payload?.workers || []).map((worker) => (
              <div key={worker.worker_id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#fbfcf8] p-4">
                <div><p className="font-black">{worker.worker_name}</p><p className="text-sm font-semibold text-[#71756f]">{worker.hostname || 'Unknown host'} · {worker.version || 'unknown version'}</p></div>
                <Badge variant={statusTone(worker.status)}>{statusIcon(worker.status)} {worker.status}</Badge>
              </div>
            ))}
          </div>
        </AdminOperationsSection>
        <AdminOperationsSection title="Recent provider jobs" description="Redacted queue history from the provider worker.">
          <div className="space-y-2">
            {jobs.length === 0 ? <p className="text-sm font-semibold text-[#71756f]">No provider jobs have run yet.</p> : null}
            {jobs.slice(0, 8).map((job) => (
              <div key={job.provider_job_id} className="flex items-center justify-between gap-3 rounded-2xl bg-[#fbfcf8] px-4 py-3 text-sm">
                <div><p className="font-black">{providerLabel(job.provider)}</p><p className="font-semibold text-[#71756f]">{job.model_resolved || job.model_requested || 'Default model'}</p></div>
                <Badge variant={statusTone(job.status)}>{job.status}</Badge>
              </div>
            ))}
          </div>
        </AdminOperationsSection>
      </div>
    </AdminOperationsShell>
  )
}
