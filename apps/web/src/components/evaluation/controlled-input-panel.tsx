'use client'

import { useEffect, useState } from 'react'
import { Braces, Eye, FileText, Image as ImageIcon, Loader2, X } from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { EvaluationUsageEstimate } from '@/lib/evaluation-agent/usage-estimate'

type PagePreview = {
  page_number: number
  text: string
  text_sha256: string
  image_sha256: string | null
  image_width: number | null
  image_height: number | null
  ocr_markdown?: string | null
  image_url?: string | null
}

type ControlledPreview = {
  execution_engine?: string
  execution_model?: string | null
  representation_id: string
  representation_version: string
  source_sha256: string
  artifact_sha256: string
  text: string
  pages: PagePreview[]
  prompts?: Array<{ judge_id: string; judge_name: string; prompt: string }>
  output_schema?: unknown
  estimate?: EvaluationUsageEstimate
  note?: string
}

async function fetchControlledPreview(versionId: string, requestBody: Record<string, unknown>) {
  const body = JSON.stringify(requestBody)
  const response = await authFetch(`/api/user/versions/${versionId}/evaluation-preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })
  const payload = await response.json().catch(() => ({}))
  if (response.status !== 202) {
    if (!response.ok) throw new Error(payload.error || 'Could not prepare input preview')
    return payload.preview as ControlledPreview
  }

  const representation = typeof (requestBody.standard_run as { document_representation?: unknown } | undefined)?.document_representation === 'string'
    ? (requestBody.standard_run as { document_representation: string }).document_representation
    : 'hybrid_text_plus_images'
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const statusResponse = await authFetch(`/api/user/versions/${versionId}/evaluation-preview/status?representation=${encodeURIComponent(representation)}`)
    const statusPayload = await statusResponse.json().catch(() => ({})) as { status?: string; error?: string }
    if (!statusResponse.ok) throw new Error(statusPayload.error || 'Could not load preview preparation status')
    if (statusPayload.status === 'failed' || statusPayload.status === 'cancelled') {
      throw new Error(statusPayload.error || 'Controlled input preparation failed')
    }
    if (statusPayload.status === 'completed') {
      const readyResponse = await authFetch(`/api/user/versions/${versionId}/evaluation-preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
      const readyPayload = await readyResponse.json().catch(() => ({}))
      if (!readyResponse.ok) throw new Error(readyPayload.error || 'Could not load prepared input preview')
      return readyPayload.preview as ControlledPreview
    }
    await new Promise((resolve) => window.setTimeout(resolve, 1500))
  }
  throw new Error('The Linux worker did not finish preparing the controlled input in time.')
}

export function EstimatedUsageSection({ estimate, loading = false, error = null, batchLabel }: {
  estimate?: EvaluationUsageEstimate | null
  loading?: boolean
  error?: string | null
  batchLabel?: string
}) {
  return (
    <section className="rounded-[22px] border border-[#b7d99e] bg-[#f2fde8] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black uppercase tracking-wide text-[#163300]">Estimated cost</h3>
          <p className="mt-1 text-xs font-semibold text-[#454745]">Preflight estimate; recorded provider usage is authoritative.</p>
        </div>
        {loading ? (
          <div className="text-sm font-black text-[#6b6f69]">Calculating…</div>
        ) : estimate ? (
          <div className="text-right">
            <div className="text-lg font-black text-[#163300]">
              {estimate.estimated_cost_usd === null ? 'Cost unavailable' : `$${estimate.estimated_cost_usd.toFixed(4)}`}
            </div>
            <div className="max-w-[280px] text-xs font-black text-[#454745]">{estimate.cost_label}</div>
          </div>
        ) : null}
      </div>
      {estimate ? (
        <div className="mt-3 grid gap-2 text-xs font-bold text-[#454745] sm:grid-cols-3">
          <span>Provider: {estimate.provider}</span>
          <span>Model: {estimate.model || 'provider default'}</span>
          <span>{batchLabel || `${estimate.judge_count} judge${estimate.judge_count === 1 ? '' : 's'} × ${estimate.repetitions} run${estimate.repetitions === 1 ? '' : 's'}`}</span>
        </div>
      ) : error ? (
        <p className="mt-3 text-xs font-bold text-[#8a1f1f]">{error}</p>
      ) : null}
    </section>
  )
}

function Panel({ preview, title, onClose }: { preview: ControlledPreview; title: string; onClose: () => void }) {
  const [showText, setShowText] = useState(true)
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-[#0e0f0c]/55 p-3 sm:p-8">
      <div className="my-2 flex max-h-[94vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-[28px] bg-[#fbfcf8] shadow-2xl sm:my-0 sm:rounded-[36px]">
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(14,15,12,0.12)] bg-white p-5 sm:p-7">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Eye className="size-5" />
              <h2 className="text-xl font-black sm:text-2xl">{title}</h2>
              <Badge variant="outline">{preview.representation_id}</Badge>
            </div>
            <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
              {preview.note || 'Only this controlled representation is available to the provider.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-black uppercase tracking-wide text-[#6b6f69]">
              <span>Representation v{preview.representation_version}</span>
              <span>Source {preview.source_sha256.slice(0, 12)}…</span>
              <span>Artifact {preview.artifact_sha256.slice(0, 12)}…</span>
            </div>
          </div>
          <Button type="button" variant="outline" size="icon" onClick={onClose} aria-label="Close payload preview">
            <X className="size-4" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-7">
          {preview.prompts?.length ? (
            <section>
              <div className="flex items-center gap-2">
                <FileText className="size-4" />
                <h3 className="text-lg font-black">Prompt sent to {preview.execution_engine || 'provider'}</h3>
              </div>
              <div className="mt-3 space-y-3">
                {preview.prompts.map((item) => (
                  <details key={item.judge_id} className="overflow-hidden rounded-[20px] border border-[rgba(14,15,12,0.12)] bg-white">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-black">{item.judge_name} · {item.judge_id}</summary>
                    <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap border-t border-[rgba(14,15,12,0.10)] bg-[#0e0f0c] p-4 text-xs font-medium leading-6 text-white/85">{item.prompt}</pre>
                  </details>
                ))}
              </div>
            </section>
          ) : null}

          {preview.output_schema ? (
            <details className="mt-6 overflow-hidden rounded-[20px] border border-[rgba(14,15,12,0.12)] bg-white">
              <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-black"><Braces className="size-4" /> Output schema</summary>
              <pre className="max-h-[360px] overflow-auto border-t border-[rgba(14,15,12,0.10)] bg-[#0e0f0c] p-4 text-xs leading-6 text-white/85">{JSON.stringify(preview.output_schema, null, 2)}</pre>
            </details>
          ) : null}

          <section className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2"><FileText className="size-4" /><h3 className="text-lg font-black">Selected text</h3></div>
              <Button type="button" variant="outline" size="sm" onClick={() => setShowText((value) => !value)}>{showText ? 'Hide text' : 'Show text'}</Button>
            </div>
            {showText ? <pre className="mt-3 max-h-[460px] overflow-auto whitespace-pre-wrap rounded-[20px] bg-white p-4 text-xs font-medium leading-6 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">{preview.text || 'No text is included in this representation.'}</pre> : null}
          </section>

          <section className="mt-6">
            <div className="flex items-center gap-2"><ImageIcon className="size-4" /><h3 className="text-lg font-black">Ordered page images</h3></div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {preview.pages.map((page) => (
                <div key={page.page_number} className="overflow-hidden rounded-[20px] border border-[rgba(14,15,12,0.12)] bg-white">
                  {page.image_url ? (
                    // Signed Supabase URLs are intentionally rendered directly; Next Image cannot optimize this private bucket.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img crossOrigin="anonymous" src={page.image_url} alt={`Page ${page.page_number}`} className="aspect-[11/8] w-full object-contain bg-[#eef3e9]" />
                  ) : <div className="grid aspect-[11/8] place-items-center bg-[#eef3e9] text-xs font-black text-[#6b6f69]">No image selected</div>}
                  <div className="p-3 text-xs font-semibold text-[#454745]">
                    <div className="font-black text-[#0e0f0c]">Page {page.page_number}</div>
                    <div className="mt-1">Text {page.text_sha256.slice(0, 10)}…</div>
                    {page.image_sha256 ? <div>Image {page.image_sha256.slice(0, 10)}…</div> : null}
                    {page.ocr_markdown ? <div className="mt-2 rounded-lg bg-[#f2fde8] p-2">OCR cleaned text retained</div> : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

export function ControlledUsageEstimate({ versionId, requestBody }: { versionId: string; requestBody: Record<string, unknown> }) {
  const [estimate, setEstimate] = useState<EvaluationUsageEstimate | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestKey = JSON.stringify(requestBody)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const timer = window.setTimeout(() => {
      fetchControlledPreview(versionId, JSON.parse(requestKey) as Record<string, unknown>)
        .then((preview) => {
          if (!cancelled) setEstimate(preview.estimate || null)
        })
        .catch((cause) => {
          if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not calculate estimate')
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 350)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [requestKey, versionId])

  return <EstimatedUsageSection estimate={estimate} loading={loading} error={error} />
}

export function ControlledUsageEstimateGroup({ versionIds, requestBody }: { versionIds: string[]; requestBody: Record<string, unknown> }) {
  const [estimate, setEstimate] = useState<EvaluationUsageEstimate | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestKey = JSON.stringify(requestBody)
  const versionKey = versionIds.join(',')

  useEffect(() => {
    let cancelled = false
    const versionIdsForRequest = versionKey ? versionKey.split(',') : []
    setLoading(true)
    setError(null)
    setEstimate(null)

    const calculate = async () => {
      const previews: ControlledPreview[] = []
      const batchSize = 4
      for (let start = 0; start < versionIdsForRequest.length; start += batchSize) {
        const batch = await Promise.all(versionIdsForRequest.slice(start, start + batchSize).map((versionId) => (
          fetchControlledPreview(versionId, JSON.parse(requestKey) as Record<string, unknown>)
        )))
        previews.push(...batch)
      }
      const estimates = previews
        .map((preview) => preview.estimate)
        .filter((value): value is EvaluationUsageEstimate => Boolean(value))
      if (estimates.length === 0) throw new Error('No usage estimate was returned')

      const first = estimates[0]
      const estimatedCost = estimates.every((item) => item.estimated_cost_usd !== null)
        ? estimates.reduce((sum, item) => sum + (item.estimated_cost_usd || 0), 0)
        : null
      const aggregated: EvaluationUsageEstimate = {
        ...first,
        page_count: estimates.reduce((sum, item) => sum + item.page_count, 0),
        input_text_tokens: estimates.reduce((sum, item) => sum + item.input_text_tokens, 0),
        image_tokens: estimates.reduce((sum, item) => sum + item.image_tokens, 0),
        output_tokens: estimates.reduce((sum, item) => sum + item.output_tokens, 0),
        total_tokens: estimates.reduce((sum, item) => sum + item.total_tokens, 0),
        estimated_cost_usd: estimatedCost,
        assumptions: Array.from(new Set(estimates.flatMap((item) => item.assumptions))),
      }
      if (!cancelled) setEstimate(aggregated)
    }

    if (versionIdsForRequest.length === 0) {
      setLoading(false)
      return () => { cancelled = true }
    }

    const timer = window.setTimeout(() => {
      calculate()
        .catch((cause) => {
          if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not calculate estimate')
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 350)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [requestKey, versionKey])

  const repetitions = estimate?.repetitions || 1
  const evaluatorCount = estimate?.judge_count || 1
  const batchLabel = `${evaluatorCount} evaluator${evaluatorCount === 1 ? '' : 's'} × ${versionIds.length} deck${versionIds.length === 1 ? '' : 's'} × ${repetitions} run${repetitions === 1 ? '' : 's'}`

  return <EstimatedUsageSection estimate={estimate} loading={loading} error={error} batchLabel={batchLabel} />
}

export function ControlledInputPreview({ versionId, requestBody }: { versionId: string; requestBody: Record<string, unknown> }) {
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<ControlledPreview | null>(null)
  const [error, setError] = useState<string | null>(null)

  const open = async () => {
    setLoading(true)
    setError(null)
    try {
      setPreview(await fetchControlledPreview(versionId, requestBody))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not prepare input preview')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={open} disabled={loading} className="h-14 px-6 text-base">
        {loading ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}
        {loading ? 'Preparing preview…' : 'Preview AI input'}
      </Button>
      {error ? <p className="basis-full text-sm font-bold text-[#8a1f1f]">{error}</p> : null}
      {preview ? <Panel preview={preview} title="AI input preview" onClose={() => setPreview(null)} /> : null}
    </>
  )
}

type ControlledPreviewTarget = {
  versionId: string
  label: string
}

export function ControlledInputPreviewGroup({ targets, requestBody }: { targets: ControlledPreviewTarget[]; requestBody: Record<string, unknown> }) {
  const [chooserOpen, setChooserOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<ControlledPreview | null>(null)
  const [selectedTarget, setSelectedTarget] = useState<ControlledPreviewTarget | null>(null)
  const [error, setError] = useState<string | null>(null)

  const open = async (target: ControlledPreviewTarget) => {
    setChooserOpen(false)
    setSelectedTarget(target)
    setLoading(true)
    setError(null)
    try {
      setPreview(await fetchControlledPreview(target.versionId, requestBody))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not prepare input preview')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setChooserOpen(true)} disabled={loading} className="h-14 px-6 text-base">
        {loading ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}
        {loading ? 'Preparing preview…' : 'Preview AI input'}
      </Button>
      {error ? <p className="basis-full text-sm font-bold text-[#8a1f1f]">{error}</p> : null}

      {chooserOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0e0f0c]/55 p-4">
          <div className="w-full max-w-2xl rounded-[28px] bg-[#fbfcf8] p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-black uppercase tracking-[0.16em] text-[#6b6f69]">Batch preview</div>
                <h2 className="mt-1 text-2xl font-black text-[#163300]">Choose a deck to inspect</h2>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
                  Each deck has its own extracted text, pages, prompt, and output schema.
                </p>
              </div>
              <Button type="button" variant="outline" size="icon" onClick={() => setChooserOpen(false)} aria-label="Close deck selector">
                <X className="size-4" />
              </Button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {targets.map((target, index) => (
                <button
                  key={target.versionId}
                  type="button"
                  onClick={() => void open(target)}
                  className="rounded-[18px] border border-[rgba(14,15,12,0.12)] bg-white p-4 text-left transition hover:border-[#163300] hover:bg-[#f2fde8]"
                >
                  <div className="text-xs font-black uppercase tracking-wide text-[#6b6f69]">Deck {index + 1}</div>
                  <div className="mt-1 font-black text-[#163300]">{target.label}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      {preview ? <Panel preview={preview} title={`${selectedTarget?.label || 'Deck'} · AI input preview`} onClose={() => setPreview(null)} /> : null}
    </>
  )
}

export function ControlledPayloadInspector({ jobId, onClose }: { jobId: string; onClose: () => void }) {
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<ControlledPreview | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    authFetch(`/api/user/evaluation-jobs/${jobId}`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(payload.error || 'Could not load evaluation payload')
        const bundle = payload.input_bundle
        if (!bundle) throw new Error('This evaluation does not have a controlled input bundle.')
        const promptResponse = bundle.prompt_url ? await fetch(bundle.prompt_url) : null
        const schemaResponse = bundle.schema_url ? await fetch(bundle.schema_url) : null
        const promptPayload = promptResponse ? await promptResponse.json().catch(() => null) : null
        const schemaPayload = schemaResponse ? await schemaResponse.json().catch(() => null) : null
        if (cancelled) return
        setPreview({
          representation_id: bundle.representation_id,
          representation_version: bundle.representation_version,
          source_sha256: bundle.source_sha256,
          artifact_sha256: bundle.artifact_sha256,
          text: (bundle.pages || []).map((page: PagePreview) => page.text || '').join('\n\n\f\n\n'),
          pages: bundle.pages || [],
          prompts: Array.isArray(promptPayload?.prompts) ? promptPayload.prompts.flatMap((item: unknown, index: number) => {
            if (typeof item === 'string') return [{ judge_id: `reviewer-${index + 1}`, judge_name: `Reviewer ${index + 1}`, prompt: item }]
            if (item && typeof item === 'object' && typeof (item as { prompt?: unknown }).prompt === 'string') {
              const recorded = item as { judge_id?: unknown; judge_name?: unknown; prompt: string }
              return [{ judge_id: typeof recorded.judge_id === 'string' ? recorded.judge_id : `reviewer-${index + 1}`, judge_name: typeof recorded.judge_name === 'string' ? recorded.judge_name : `Reviewer ${index + 1}`, prompt: recorded.prompt }]
            }
            return []
          }) : [],
          output_schema: schemaPayload,
          note: `Recorded provider payload · ${bundle.provider || 'unknown provider'} · model ${bundle.model || 'not resolved'}`,
        })
      })
      .catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load evaluation payload') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [jobId])

  if (loading) return <div className="fixed inset-0 z-[80] grid place-items-center bg-[#0e0f0c]/55"><Loader2 className="size-8 animate-spin text-white" /></div>
  if (error) return <div className="fixed inset-0 z-[80] grid place-items-center bg-[#0e0f0c]/55 p-5"><div className="rounded-[24px] bg-white p-6"><p className="font-bold text-[#8a1f1f]">{error}</p><Button className="mt-4" onClick={onClose}>Close</Button></div></div>
  return preview ? <Panel preview={preview} title="Recorded AI payload" onClose={onClose} /> : null
}
