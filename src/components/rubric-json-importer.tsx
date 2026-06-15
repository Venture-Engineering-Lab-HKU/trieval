'use client'

import { useMemo, useRef, useState } from 'react'
import { Braces, Check, Eraser, FileJson, MousePointer2, WandSparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { EvaluationMetric } from '@/lib/types'

type RubricJsonImporterProps = {
  metrics?: EvaluationMetric[]
  onImport: (metrics: EvaluationMetric[]) => void
}

const examplePayload = {
  metrics: [
    {
      id: 'business_development_potential',
      name: 'Business Development Potential',
      description: 'Problem significance, market need, GTM credibility, and commercial upside.',
      weight: 25,
      subcriteria: [
        { id: 'problem_significance', name: 'Problem significance', description: 'The problem is clear, urgent, and consequential.', weight: 25 },
        { id: 'market_evidence', name: 'Market evidence', description: 'The deck provides specific market, customer, or demand evidence.', weight: 30 },
        { id: 'gtm_credibility', name: 'GTM credibility', description: 'The go-to-market path is specific and plausible.', weight: 25 },
        { id: 'positioning_advantage', name: 'Positioning advantage', description: 'The team has a credible reason to win.', weight: 20 },
      ],
    },
  ],
}

function jsonString(value: unknown): string {
  return JSON.stringify(value, null, 2)
}

function editablePayloadFromMetrics(metrics: EvaluationMetric[] | undefined): string {
  if (!metrics?.length) return jsonString(examplePayload)
  return jsonString({
    metrics: metrics.map((metric) => ({
      id: metric.id,
      name: metric.name,
      description: metric.description,
      weight: metric.weight,
      order: metric.order,
      subcriteria: metric.subcriteria,
      evidence_requirements: metric.evidence_requirements,
    })),
  })
}

function normalizeId(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48)
}

function metricsFromPayload(payload: unknown): unknown {
  if (Array.isArray(payload)) return payload
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    if (Array.isArray(record.metrics)) return record.metrics
    const rubric = record.rubric
    if (rubric && typeof rubric === 'object' && Array.isArray((rubric as Record<string, unknown>).metrics)) {
      return (rubric as Record<string, unknown>).metrics
    }
  }
  return null
}

function normalizeMetric(value: unknown, index: number): EvaluationMetric {
  if (!value || typeof value !== 'object') {
    throw new Error(`Metric ${index + 1} must be an object`)
  }

  const metric = value as Record<string, unknown>
  const name = typeof metric.name === 'string' && metric.name.trim()
    ? metric.name.trim()
    : `Metric ${index + 1}`
  const idSource = typeof metric.id === 'string' && metric.id.trim() ? metric.id : name
  const weight = Number(metric.weight)

  if (!Number.isFinite(weight) || weight <= 0) {
    throw new Error(`Metric ${name} needs a positive weight`)
  }

  const subcriteria = Array.isArray(metric.subcriteria)
    ? metric.subcriteria.map((item, subIndex) => {
        if (!item || typeof item !== 'object') {
          throw new Error(`Subcriterion ${subIndex + 1} in ${name} must be an object`)
        }
        const subcriterion = item as Record<string, unknown>
        const subName = typeof subcriterion.name === 'string' && subcriterion.name.trim()
          ? subcriterion.name.trim()
          : `Subcriterion ${subIndex + 1}`
        return {
          id: normalizeId(typeof subcriterion.id === 'string' && subcriterion.id.trim() ? subcriterion.id : subName),
          name: subName,
          description: typeof subcriterion.description === 'string' && subcriterion.description.trim()
            ? subcriterion.description.trim()
            : `Evidence quality for ${subName}`,
          weight: Number.isFinite(Number(subcriterion.weight)) ? Number(subcriterion.weight) : undefined,
        }
      })
    : undefined

  return {
    id: normalizeId(idSource),
    name,
    description: typeof metric.description === 'string' && metric.description.trim()
      ? metric.description.trim()
      : `Evaluate ${name} using visible evidence.`,
    weight,
    order: Number.isFinite(Number(metric.order)) ? Number(metric.order) : index + 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    subcriteria,
    evidence_requirements: Array.isArray(metric.evidence_requirements)
      ? metric.evidence_requirements.filter((item): item is string => typeof item === 'string')
      : undefined,
  }
}

function parseRubricJson(value: string): EvaluationMetric[] {
  const parsed = JSON.parse(value)
  const rawMetrics = metricsFromPayload(parsed)
  if (!Array.isArray(rawMetrics) || rawMetrics.length === 0) {
    throw new Error('JSON must be an array of metrics or an object with a metrics array')
  }

  const metrics = rawMetrics.map(normalizeMetric)
  if (metrics.length > 15) {
    throw new Error('Maximum 15 metrics allowed')
  }
  const ids = new Set<string>()
  for (const metric of metrics) {
    if (metric.weight > 50) throw new Error(`Metric ${metric.name} weight cannot exceed 50`)
    if (ids.has(metric.id)) throw new Error(`Duplicate metric id: ${metric.id}`)
    ids.add(metric.id)
  }

  const totalWeight = metrics.reduce((sum, metric) => sum + metric.weight, 0)
  if (Math.abs(totalWeight - 100) > 0.01) {
    throw new Error(`Weights must sum to 100. Current total: ${totalWeight}`)
  }

  return metrics
    .sort((left, right) => left.order - right.order)
    .map((metric, index) => ({ ...metric, order: index + 1 }))
}

export function RubricJsonImporter({ metrics: currentMetrics, onImport }: RubricJsonImporterProps) {
  const [open, setOpen] = useState(false)
  const [json, setJson] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const currentRubricJson = useMemo(() => editablePayloadFromMetrics(currentMetrics), [currentMetrics])

  const toggleOpen = () => {
    setOpen((current) => {
      const next = !current
      if (next && !json.trim()) setJson(currentRubricJson)
      return next
    })
  }

  const selectAllJson = () => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.focus()
    textarea.setSelectionRange(0, textarea.value.length)
  }

  const formatJson = () => {
    try {
      setJson(jsonString(JSON.parse(json)))
      requestAnimationFrame(() => textareaRef.current?.focus())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Invalid JSON')
    }
  }

  const resetToCurrentRubric = () => {
    setJson(currentRubricJson)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  const importJson = () => {
    try {
      const metrics = parseRubricJson(json)
      onImport(metrics)
      setJson('')
      setOpen(false)
      toast.success(`Imported ${metrics.length} metric${metrics.length === 1 ? '' : 's'} from JSON`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Invalid rubric JSON')
    }
  }

  const lineCount = json ? json.split('\n').length : 0

  return (
    <div className="rounded-[18px] border border-dashed border-[rgba(14,15,12,0.16)] bg-[#fbfcf8] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-[#0e0f0c]">Temporary JSON import</h3>
          <p className="mt-1 text-xs font-semibold text-[#454745]">
            Edit or paste a metrics array or a JSON object with `metrics`. This replaces the current unsaved rubric.
          </p>
        </div>
        <Button variant="outline" onClick={toggleOpen} className="rounded-full font-black">
          {open ? <X className="size-4" /> : <Braces className="size-4" />}
          {open ? 'Close JSON' : 'Import JSON'}
        </Button>
      </div>

      {open ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={selectAllJson} className="h-9 rounded-full px-3 text-xs font-black">
                <MousePointer2 className="size-3.5" />
                Select all
              </Button>
              <Button type="button" variant="outline" onClick={formatJson} disabled={!json.trim()} className="h-9 rounded-full px-3 text-xs font-black">
                <WandSparkles className="size-3.5" />
                Format
              </Button>
              <Button type="button" variant="outline" onClick={resetToCurrentRubric} className="h-9 rounded-full px-3 text-xs font-black">
                <FileJson className="size-3.5" />
                Current rubric
              </Button>
              <Button type="button" variant="outline" onClick={() => setJson('')} disabled={!json} className="h-9 rounded-full px-3 text-xs font-black">
                <Eraser className="size-3.5" />
                Clear
              </Button>
            </div>
            <p className="text-xs font-semibold text-[#454745]">
              {lineCount.toLocaleString()} lines · {json.length.toLocaleString()} characters
            </p>
          </div>
          <Textarea
            ref={textareaRef}
            value={json}
            onChange={(event) => setJson(event.target.value)}
            placeholder={jsonString(examplePayload)}
            spellCheck={false}
            wrap="off"
            rows={24}
            className="h-[min(70vh,760px)] min-h-[420px] resize-y overflow-auto rounded-[16px] bg-white font-mono text-[13px] leading-5 text-[#0e0f0c] placeholder:text-[#777b75]"
          />
          <Button onClick={importJson} disabled={!json.trim()} className="rounded-full font-black">
            <Check className="size-4" />
            Use this JSON
          </Button>
        </div>
      ) : null}
    </div>
  )
}
