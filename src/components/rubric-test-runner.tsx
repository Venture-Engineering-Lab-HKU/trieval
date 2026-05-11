'use client'

import { useState, useRef } from 'react'
import {
  Upload,
  Loader2,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  FileText,
  Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import type { LLMProvider, EvaluationMetric } from '@/lib/types'
import { LLM_PROVIDER_ORDER, LLM_CONFIGS } from '@/lib/llm-providers'

interface TestResult {
  score: number
  pass_fail: boolean
  criterion_scores: Record<string, number>
  feedback_pros: string[]
  feedback_cons: string[]
  recommendations: string[]
  reject_reasons?: string[]
  judge_used: string
  llm_provider_used: string
  metrics_used: EvaluationMetric[]
}

interface Props {
  cohortId: string
}

export function RubricTestRunner({ cohortId }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [llmProvider, setLlmProvider] = useState<LLMProvider | ''>('')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<TestResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    pros: true,
    cons: true,
    recs: true,
    scores: false,
  })
  const fileInputRef = useRef<HTMLInputElement>(null)

  const toggleSection = (key: string) =>
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }))

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f && f.type !== 'application/pdf') {
      toast.error('Only PDF files are accepted')
      return
    }
    setFile(f ?? null)
    setResult(null)
    setError(null)
  }


  const runTest = async () => {
    if (!file) {
      toast.error('Please select a PDF file first')
      return
    }

    setRunning(true)
    setResult(null)
    setError(null)

    try {
      // Upload the PDF file as FormData — the backend parses it with pdf-parse-fork
      const formData = new FormData()
      formData.append('file', file)
      if (llmProvider) formData.append('llm_provider', llmProvider)

      const res = await authFetch(`/api/cohorts/${cohortId}/test-pdf`, {
        method: 'POST',
        body: formData,
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Evaluation failed')
      }

      const data = await res.json() as TestResult
      setResult(data)
      toast.success('Test evaluation complete')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong'
      setError(msg)
      toast.error(msg)
    } finally {
      setRunning(false)
    }
  }


  const scoreColor = (score: number) => {
    if (score >= 70) return 'text-emerald-600'
    if (score >= 50) return 'text-amber-600'
    return 'text-red-600'
  }

  const criterionBarWidth = (score: number, max: number) =>
    `${Math.round((score / max) * 100)}%`

  return (
    <div className="space-y-6">
      {/* Upload zone */}
      <div
        className="rounded-[22px] border-2 border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-8 text-center transition hover:border-[#9fe870] hover:bg-[#f2fde8] cursor-pointer"
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const f = e.dataTransfer.files?.[0]
          if (f?.type === 'application/pdf') {
            setFile(f)
            setResult(null)
            setError(null)
          } else {
            toast.error('Only PDF files are accepted')
          }
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={handleFileChange}
        />
        {file ? (
          <div className="flex flex-col items-center gap-2">
            <FileText className="size-8 text-[#163300]" />
            <p className="font-black text-[#0e0f0c]">{file.name}</p>
            <p className="text-xs text-[#454745]">{(file.size / 1024).toFixed(0)} KB</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <Upload className="size-8 text-[#454745]" />
            <p className="font-semibold text-[#454745]">
              Drop a PDF here or <span className="underline text-[#163300]">browse</span>
            </p>
            <p className="text-xs text-[#454745]">Text-based PDFs only (not scanned images)</p>
          </div>
        )}
      </div>

      {/* LLM override */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-col gap-1.5 flex-1 min-w-[200px]">
          <label className="text-xs font-black text-[#0e0f0c]">LLM Provider (optional override)</label>
          <Select
            value={llmProvider}
            onValueChange={(v) => setLlmProvider(v as LLMProvider)}
          >
            <SelectTrigger className="border-gray-200 focus:ring-[#163300]">
              <SelectValue placeholder="Use cohort default" />
            </SelectTrigger>
            <SelectContent>
              {LLM_PROVIDER_ORDER.map((p) => (
                <SelectItem key={p} value={p}>
                  {LLM_CONFIGS[p].model}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          id="run-test-evaluation-btn"
          onClick={runTest}
          disabled={running || !file}
          className="mt-5 h-11 rounded-full px-8 font-black bg-[#163300] hover:bg-[#0e0f0c] text-white"
        >
          {running ? (
            <>
              <Loader2 className="size-4 animate-spin mr-2" />
              Running…
            </>
          ) : (
            <>
              <Zap className="size-4 mr-2" />
              Run test evaluation
            </>
          )}
        </Button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-[18px] border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Result */}
      {result && (
        <div className="space-y-4">
          {/* Overall score header */}
          <div className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-black text-[#454745] uppercase tracking-widest">Overall score</p>
                <p className={`mt-1 text-6xl font-black leading-none ${scoreColor(result.score)}`}>
                  {result.score.toFixed(1)}
                  <span className="text-2xl text-[#454745]">/100</span>
                </p>
                <p className="mt-2 text-xs font-semibold text-[#454745]">
                  Judge: {result.judge_used} · LLM: {result.llm_provider_used}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <Badge
                  className={`rounded-full text-sm font-black px-4 py-1.5 ${
                    result.pass_fail
                      ? 'bg-[#e2f6d5] text-[#163300] hover:bg-[#e2f6d5]'
                      : 'bg-[#fde8e8] text-[#8a1f1f] hover:bg-[#fde8e8]'
                  }`}
                >
                  {result.pass_fail ? (
                    <><CheckCircle2 className="size-4 mr-1.5" />Pass</>
                  ) : (
                    <><XCircle className="size-4 mr-1.5" />Fail</>
                  )}
                </Badge>
                <p className="text-xs font-semibold text-[#454745]">⚠️ Ephemeral — not saved</p>
              </div>
            </div>

            {/* Criterion score bars */}
            <div className="mt-6 space-y-2">
              <button
                className="flex w-full items-center justify-between text-sm font-black text-[#0e0f0c]"
                onClick={() => toggleSection('scores')}
              >
                Criterion breakdown
                {expandedSections.scores ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </button>
              {expandedSections.scores && (
                <div className="mt-3 space-y-2">
                  {result.metrics_used.map((m) => {
                    const rawScore = result.criterion_scores[m.id] ?? 0
                    const maxScore = m.max_score ?? 10
                    const pct = Math.round((rawScore / maxScore) * 100)
                    return (
                      <div key={m.id}>
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-[#0e0f0c]">{m.name}</span>
                          <span className={pct >= 70 ? 'text-emerald-600' : pct >= 50 ? 'text-amber-600' : 'text-red-600'}>
                            {rawScore}/{maxScore}
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full rounded-full bg-[#f0f1ee]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              pct >= 70 ? 'bg-emerald-400' : pct >= 50 ? 'bg-amber-400' : 'bg-red-400'
                            }`}
                            style={{ width: criterionBarWidth(rawScore, maxScore) }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Rejection reasons */}
            {!result.pass_fail && result.reject_reasons && result.reject_reasons.length > 0 && (
              <div className="mt-4 rounded-[14px] bg-[#fde8e8] px-4 py-3">
                <p className="text-xs font-black text-[#8a1f1f]">Rejection reasons</p>
                <ul className="mt-1 space-y-0.5">
                  {result.reject_reasons.map((r, i) => (
                    <li key={i} className="text-xs font-semibold text-[#8a1f1f]">• {r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Pros */}
          {result.feedback_pros.length > 0 && (
            <div className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
              <button
                className="flex w-full items-center justify-between font-black text-[#0e0f0c]"
                onClick={() => toggleSection('pros')}
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-500" /> Strengths
                </span>
                {expandedSections.pros ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </button>
              {expandedSections.pros && (
                <ul className="mt-3 space-y-1.5">
                  {result.feedback_pros.map((p, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm font-semibold text-[#0e0f0c]">
                      <span className="mt-0.5 size-1.5 rounded-full bg-emerald-400 shrink-0" />
                      {p}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Cons */}
          {result.feedback_cons.length > 0 && (
            <div className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
              <button
                className="flex w-full items-center justify-between font-black text-[#0e0f0c]"
                onClick={() => toggleSection('cons')}
              >
                <span className="flex items-center gap-2">
                  <XCircle className="size-4 text-red-400" /> Weaknesses
                </span>
                {expandedSections.cons ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </button>
              {expandedSections.cons && (
                <ul className="mt-3 space-y-1.5">
                  {result.feedback_cons.map((c, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm font-semibold text-[#0e0f0c]">
                      <span className="mt-0.5 size-1.5 rounded-full bg-red-400 shrink-0" />
                      {c}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Recommendations */}
          {result.recommendations.length > 0 && (
            <div className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
              <button
                className="flex w-full items-center justify-between font-black text-[#0e0f0c]"
                onClick={() => toggleSection('recs')}
              >
                <span>Recommendations</span>
                {expandedSections.recs ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </button>
              {expandedSections.recs && (
                <ol className="mt-3 space-y-1.5 list-decimal list-inside">
                  {result.recommendations.map((r, i) => (
                    <li key={i} className="text-sm font-semibold text-[#0e0f0c]">{r}</li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
