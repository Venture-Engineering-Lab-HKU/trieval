'use client'

import { useId, useMemo, useRef, useState } from 'react'
import { Braces, Check, Eraser, FileJson, MousePointer2, WandSparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import type { EvaluationMetric } from '@/lib/types'

type RubricJsonImporterProps = {
  metrics?: EvaluationMetric[]
  onImport: (metrics: EvaluationMetric[]) => void
}

const examplePayload = {
  metrics: [
    {
      id: 'investor_readiness',
      name: 'Investor Readiness',
      description: 'Would an investor understand the opportunity, proof, business model, team, and ask?',
      weight: 100,
      subcriteria: [
        { id: 'market_scale', name: 'Market scale', description: 'Market size, segment clarity, beachhead, and venture-scale potential.', weight: 18 },
        { id: 'traction_validation', name: 'Traction / validation', description: 'Revenue, pilots, customers, LOIs, growth, retention, or demand proof.', weight: 24 },
        { id: 'business_model', name: 'Business model', description: 'Pricing, monetization, margins, sales model, and commercial logic.', weight: 18 },
        { id: 'team_execution', name: 'Team execution', description: 'Founder-market fit, team capability, relevant experience, and execution credibility.', weight: 16 },
        { id: 'fundraising_ask', name: 'Fundraising ask', description: 'Round, use of funds, milestones, and financing logic.', weight: 14 },
        { id: 'moat_competition', name: 'Moat / competition', description: 'Competitive differentiation, defensibility, IP, data advantage, or switching costs.', weight: 10 },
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
  if (metrics.length > 100) {
    throw new Error('Maximum 100 metrics allowed')
  }
  const ids = new Set<string>()
  for (const metric of metrics) {
    if (metric.weight > 100) throw new Error(`Metric ${metric.name} weight cannot exceed 100`)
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
  const editorId = useId()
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
    <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-muted/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Rubric JSON import</h3>
          <p className="mt-1 text-xs font-semibold text-muted-foreground">
            Paste a metrics array or an object with metrics. This replaces the unsaved rubric draft.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={toggleOpen} aria-expanded={open} aria-controls={editorId}>
          {open ? <X className="size-4" /> : <Braces className="size-4" />}
          {open ? 'Close JSON' : 'Import JSON'}
        </Button>
      </div>

      {open ? (
        <div id={editorId} className="mt-4 min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={selectAllJson}>
                <MousePointer2 className="size-3.5" />
                Select all
              </Button>
              <Button type="button" variant="outline" onClick={formatJson} disabled={!json.trim()}>
                <WandSparkles className="size-3.5" />
                Format
              </Button>
              <Button type="button" variant="outline" onClick={resetToCurrentRubric}>
                <FileJson className="size-3.5" />
                Current rubric
              </Button>
              <Button type="button" variant="outline" onClick={() => setJson('')} disabled={!json}>
                <Eraser className="size-3.5" />
                Clear
              </Button>
            </div>
            <p className="text-xs font-semibold text-muted-foreground">
              {lineCount.toLocaleString()} lines · {json.length.toLocaleString()} characters
            </p>
          </div>
          <Field label="Rubric JSON" hint="Import replaces only the local draft. Use the surrounding settings' save action to persist it.">
            {(control) => <Textarea {...control}
              ref={textareaRef}
              value={json}
              onChange={(event) => setJson(event.target.value)}
              placeholder={jsonString(examplePayload)}
              spellCheck={false}
              wrap="off"
              rows={24}
              className="h-[min(65dvh,640px)] min-h-64 resize-y overflow-auto font-mono text-sm leading-5"
            />}
          </Field>
          <Button type="button" onClick={importJson} disabled={!json.trim()}>
            <Check className="size-4" />
            Use this JSON
          </Button>
        </div>
      ) : null}
    </div>
  )
}
