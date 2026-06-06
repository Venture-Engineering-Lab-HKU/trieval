'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Eye,
  FileSearch,
  Loader2,
  SplitSquareHorizontal,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageLoader } from '@/components/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'

const GEMINI_MODELS = [
  {
    id: 'gemini-3-flash-preview',
    name: 'Gemini 3 Flash Preview',
    note: 'Official current fast 3-series',
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro Preview',
    note: 'Official current Pro target',
  },
  {
    id: 'gemini-3.1-flash-lite-preview',
    name: 'Gemini 3.1 Flash-Lite Preview',
    note: 'Fast long-deck stress test',
  },
  {
    id: 'gemini-3-flash',
    name: 'Gemini 3 Flash',
    note: 'Stable alias check',
  },
  {
    id: 'gemini-3-pro',
    name: 'Gemini 3 Pro',
    note: 'Stable alias check',
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    note: 'Old baseline',
  },
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    note: 'Old stronger baseline',
  },
]

type DeckOption = {
  deck_id: string
  title: string
  track: string | null
  pitch_file: string
  status: string
  request_type: string
  file_url: string
  created_at: string
}

type EvaluationMetric = {
  id: string
  name: string
  description: string
  weight: number
  order: number
  min_score?: number
  max_score?: number
}

type JudgeMethodEvaluation = {
  source: 'native' | 'vision'
  judge_id: string
  judge_name: string
  judge_title: string
  judge_firm: string
  overall_score: number
  pass_fail: boolean
  recommend_vote: 'Y' | 'N'
  criterion_scores: Record<string, number>
  criterion_reasoning: Record<string, string>
  comments: string
  rejection_reasons: string[]
  pros: string[]
  cons: string[]
  recommendations: string[]
}

type SourceAggregate = {
  average_score: number
  pass_count: number
  pass_rate: number
  judge_count: number
  criteria_averages: Record<string, number>
  strongest_metric_id: string | null
  weakest_metric_id: string | null
}

type CompareResult = {
  deck_id: string
  source: string
  generated_at: string
  pdf_download_ms: number
  research_mode: 'standard' | 'advanced'
  rubric: {
    metrics: EvaluationMetric[]
    rejection_reasons: string[]
  }
  judges: Array<{
    judge_id: string
    name: string
    title: string
    firm: string
    expertise: string
    personality: string
  }>
  native: {
    provider: string
    duration_ms: number
    page_count: number | null
    stats: { char_count: number; word_count: number; line_count: number }
    preview: string
    truncated: boolean
    evaluation_text_truncated: boolean
  }
  vision: {
    provider: string
    model: string
    duration_ms: number
    research_duration_ms: number
    stats: { char_count: number; word_count: number; line_count: number }
    preview: string
    truncated: boolean
    evaluation_text_truncated: boolean
    analysis: {
      startup_name: string
      summary: string
      visual_quality: string
      chart_quality: string
      strengths: string[]
      risks: string[]
      missing_information: string[]
    }
    research: {
      duration_ms: number
      queries: Array<{
        query: string
        answer: string
        results: Array<{ title?: string; url?: string; content?: string; score?: number }>
      }>
      evidenceText: string
    } | null
  }
  evaluation: {
    duration_ms: number
    model: string
    comparison: {
      native: SourceAggregate
      vision: SourceAggregate
      native_judges: JudgeMethodEvaluation[]
      vision_judges: JudgeMethodEvaluation[]
      score_delta: number
      material_differences: string[]
      what_vision_added: string[]
      routing_recommendation: string
    }
  }
}

function formatMs(value: number) {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}s`
  return `${value}ms`
}

function formatNumber(value: number | null | undefined) {
  if (value === null || value === undefined) return '-'
  return new Intl.NumberFormat().format(value)
}

function ScoreBar({ label, value, max = 10 }: { label: string; value: number; max?: number }) {
  return (
    <div className="rounded-[16px] bg-[#f7f8f4] p-3">
      <div className="flex items-center justify-between gap-3 text-sm font-black">
        <span>{label}</span>
        <span>{Number(value).toFixed(1)}</span>
      </div>
      <div className="mt-2 h-2 rounded-full bg-[#e1e4dc]">
        <div
          className="h-2 rounded-full bg-[#9fe870]"
          style={{ width: `${Math.max(0, Math.min(100, (Number(value) / max) * 100))}%` }}
        />
      </div>
    </div>
  )
}

function AggregateReport({
  title,
  aggregate,
  metrics,
}: {
  title: string
  aggregate: SourceAggregate
  metrics: EvaluationMetric[]
}) {
  return (
    <Card className="overflow-hidden rounded-[28px]">
      <CardContent className="p-0">
        <div className="flex items-start justify-between gap-5 border-b border-[#dedfd8] p-5">
          <div>
            <h3 className="text-2xl font-black">{title}</h3>
            <p className="mt-1 text-sm font-bold text-[#50524e]">
              {aggregate.pass_count}/{aggregate.judge_count} judges recommended this source.
            </p>
          </div>
          <div className="rounded-[20px] bg-[#0e0f0c] px-5 py-4 text-white">
            <div className="text-xs font-black uppercase text-[#a9aca3]">Average</div>
            <div className="text-4xl font-black">{Number(aggregate.average_score).toFixed(1)}</div>
            <div className="mt-1 text-sm font-black text-[#9fe870]">{aggregate.pass_rate}% pass rate</div>
          </div>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid gap-2 sm:grid-cols-2">
            {metrics.map((metric) => (
              <ScoreBar
                key={metric.id}
                label={metric.name}
                value={aggregate.criteria_averages[metric.id] || 0}
                max={metric.max_score || 10}
              />
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function JudgeReportCard({
  report,
  metrics,
}: {
  report: JudgeMethodEvaluation
  metrics: EvaluationMetric[]
}) {
  return (
    <div className="rounded-[22px] border border-[#dedfd8] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-lg font-black">{report.judge_name}</div>
          <div className="mt-1 text-xs font-black uppercase text-[#50524e]">
            {[report.judge_title, report.judge_firm].filter(Boolean).join(' - ') || report.judge_id}
          </div>
        </div>
        <div className="rounded-[16px] bg-[#0e0f0c] px-4 py-3 text-right text-white">
          <div className="text-2xl font-black">{Number(report.overall_score).toFixed(1)}</div>
          <div className="text-xs font-black text-[#9fe870]">{report.pass_fail ? 'Recommended' : 'Not recommended'}</div>
        </div>
      </div>

      <p className="mt-3 text-sm font-bold leading-6 text-[#30322d]">{report.comments}</p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {metrics.map((metric) => (
          <ScoreBar
            key={metric.id}
            label={metric.name}
            value={report.criterion_scores[metric.id] || 0}
            max={metric.max_score || 10}
          />
        ))}
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <div className="rounded-[16px] bg-[#f7f8f4] p-3">
          <div className="text-xs font-black uppercase text-[#50524e]">Pros</div>
          <ul className="mt-2 space-y-1 text-sm font-bold leading-5">
            {report.pros.slice(0, 3).map((item) => <li key={item}>- {item}</li>)}
          </ul>
        </div>
        <div className="rounded-[16px] bg-[#f7f8f4] p-3">
          <div className="text-xs font-black uppercase text-[#50524e]">Cons</div>
          <ul className="mt-2 space-y-1 text-sm font-bold leading-5">
            {report.cons.slice(0, 3).map((item) => <li key={item}>- {item}</li>)}
          </ul>
        </div>
        <div className="rounded-[16px] bg-[#f7f8f4] p-3">
          <div className="text-xs font-black uppercase text-[#50524e]">Recommendations</div>
          <ul className="mt-2 space-y-1 text-sm font-bold leading-5">
            {report.recommendations.slice(0, 3).map((item) => <li key={item}>- {item}</li>)}
          </ul>
        </div>
      </div>
    </div>
  )
}

function JudgeMethodSection({
  title,
  aggregate,
  reports,
  metrics,
}: {
  title: string
  aggregate: SourceAggregate
  reports: JudgeMethodEvaluation[]
  metrics: EvaluationMetric[]
}) {
  return (
    <div className="space-y-4">
      <AggregateReport title={title} aggregate={aggregate} metrics={metrics} />
      <Card className="rounded-[28px]">
        <CardContent className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-2xl font-black">Three judge reports</h3>
            <div className="rounded-full bg-[#e2f8d4] px-4 py-2 text-sm font-black text-[#173500]">
              Production prompt path
            </div>
          </div>
          {reports.map((report) => (
            <JudgeReportCard key={`${report.source}-${report.judge_id}`} report={report} metrics={metrics} />
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function SourcePanel({
  title,
  subtitle,
  duration,
  stats,
  preview,
}: {
  title: string
  subtitle: string
  duration: number
  stats: { char_count: number; word_count: number; line_count: number }
  preview: string
}) {
  return (
    <Card className="overflow-hidden rounded-[28px]">
      <CardContent className="p-0">
        <div className="flex items-start justify-between gap-4 border-b border-[#dedfd8] p-5">
          <div>
            <h3 className="text-2xl font-black">{title}</h3>
            <p className="mt-1 text-sm font-bold text-[#50524e]">{subtitle}</p>
          </div>
          <div className="rounded-full bg-[#0e0f0c] px-4 py-2 text-sm font-black text-white">
            {formatMs(duration)}
          </div>
        </div>
        <div className="grid gap-3 p-5 sm:grid-cols-3">
          <div className="rounded-[18px] bg-[#f7f8f4] p-4">
            <div className="text-xs font-black uppercase text-[#50524e]">Characters</div>
            <div className="mt-2 text-3xl font-black">{formatNumber(stats.char_count)}</div>
          </div>
          <div className="rounded-[18px] bg-[#f7f8f4] p-4">
            <div className="text-xs font-black uppercase text-[#50524e]">Words</div>
            <div className="mt-2 text-3xl font-black">{formatNumber(stats.word_count)}</div>
          </div>
          <div className="rounded-[18px] bg-[#f7f8f4] p-4">
            <div className="text-xs font-black uppercase text-[#50524e]">Lines</div>
            <div className="mt-2 text-3xl font-black">{formatNumber(stats.line_count)}</div>
          </div>
        </div>
        <div className="px-5 pb-5">
          <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-[20px] bg-[#0e0f0c] p-4 text-sm font-semibold leading-6 text-[#f7f8f4]">
            {preview || 'No preview returned.'}
          </pre>
        </div>
      </CardContent>
    </Card>
  )
}

function ResearchSources({
  research,
}: {
  research: NonNullable<CompareResult['vision']['research']>
}) {
  return (
    <Card className="overflow-hidden rounded-[28px]">
      <CardContent className="space-y-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black">Tavily research</h2>
            <p className="mt-1 text-sm font-bold text-[#50524e]">
              External sources added to the vision evidence before the same three production judges scored it.
            </p>
          </div>
          <div className="rounded-full bg-[#0e0f0c] px-4 py-2 text-sm font-black text-white">
            {formatMs(research.duration_ms)}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {research.queries.map((query) => (
            <div key={query.query} className="rounded-[20px] bg-[#f7f8f4] p-4">
              <div className="text-xs font-black uppercase text-[#50524e]">Query</div>
              <div className="mt-1 text-sm font-black">{query.query}</div>
              {query.answer ? (
                <p className="mt-3 text-sm font-bold leading-6 text-[#30322d]">{query.answer}</p>
              ) : null}
              <div className="mt-3 space-y-2">
                {query.results.map((source) => (
                  <a
                    key={`${query.query}-${source.url || source.title}`}
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-[14px] bg-white p-3 text-sm font-bold hover:underline"
                  >
                    {source.title || source.url || 'Untitled source'}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export default function PdfMethodTestPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin', 'user', 'entrepreneur'])
  const [decks, setDecks] = useState<DeckOption[]>([])
  const [selectedDeckId, setSelectedDeckId] = useState('')
  const [loadingDecks, setLoadingDecks] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<CompareResult | null>(null)
  const [geminiModel, setGeminiModel] = useState(GEMINI_MODELS[0].id)
  const [sourceMode, setSourceMode] = useState<'existing' | 'upload'>('existing')
  const [researchMode, setResearchMode] = useState<'standard' | 'advanced'>('standard')
  const [uploadedPdf, setUploadedPdf] = useState<File | null>(null)
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState('')

  useEffect(() => {
    if (!authorized) return

    const loadDecks = async () => {
      setLoadingDecks(true)
      try {
        const response = await authFetch('/api/ocr/decks')
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error || 'Failed to load decks')
        const nextDecks = payload.data || []
        setDecks(nextDecks)
        if (nextDecks[0]) setSelectedDeckId(nextDecks[0].deck_id)
      } catch (caughtError) {
        setError(caughtError instanceof Error ? caughtError.message : 'Failed to load decks')
      } finally {
        setLoadingDecks(false)
      }
    }

    loadDecks()
  }, [authorized])

  const selectedDeck = useMemo(
    () => decks.find((deck) => deck.deck_id === selectedDeckId) || null,
    [decks, selectedDeckId]
  )
  const activePdfName = sourceMode === 'upload'
    ? uploadedPdf?.name || 'No PDF uploaded'
    : selectedDeck
      ? `${selectedDeck.title} - ${selectedDeck.pitch_file}`
      : 'No deck selected'
  const activePreviewUrl = sourceMode === 'upload' ? uploadedPreviewUrl : selectedDeck?.file_url

  useEffect(() => {
    if (!uploadedPdf) {
      setUploadedPreviewUrl('')
      return
    }

    const url = URL.createObjectURL(uploadedPdf)
    setUploadedPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [uploadedPdf])

  const runComparison = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (sourceMode === 'existing' && !selectedDeck) {
      setError('Choose a PDF first.')
      return
    }
    if (sourceMode === 'upload' && !uploadedPdf) {
      setError('Upload a PDF first.')
      return
    }

    setRunning(true)
    setError('')
    setResult(null)

    try {
      const response = sourceMode === 'upload' && uploadedPdf
        ? await authFetch('/api/research/pdf-method-compare', {
          method: 'POST',
          body: (() => {
            const formData = new FormData()
            formData.set('pdf', uploadedPdf)
            formData.set('gemini_model', geminiModel)
            formData.set('research_mode', researchMode)
            return formData
          })(),
        })
        : await authFetch('/api/research/pdf-method-compare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deck_id: selectedDeck?.deck_id,
            gemini_model: geminiModel,
            research_mode: researchMode,
          }),
        })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Comparison failed')
      setResult(payload)
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Comparison failed')
    } finally {
      setRunning(false)
    }
  }

  if (checking) return <PageLoader label="Opening PDF method test" />
  if (!authorized) return null

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-8 text-[#0e0f0c]">
      <div className="mx-auto w-full max-w-[1720px] space-y-6">
        <header className="grid gap-5 rounded-[32px] bg-[#0e0f0c] p-7 text-white lg:grid-cols-[minmax(0,1fr)_minmax(520px,640px)] lg:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#1f211c] px-4 py-2 text-sm font-black text-[#9fe870]">
              <SplitSquareHorizontal className="size-4" />
              Disposable research page
            </div>
            <h1 className="max-w-4xl text-5xl font-black tracking-normal md:text-6xl">
              Native parser versus Gemini PDF vision.
            </h1>
            <p className="mt-4 max-w-3xl text-base font-semibold leading-7 text-[#c6c8c0]">
              This compares extracted native text against a Gemini visual/textual deck analysis, then scores both
              methods with the same evaluator. No results are saved.
            </p>
          </div>

          <form onSubmit={runComparison} className="rounded-[24px] bg-white p-4 text-[#0e0f0c]">
            <div className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  { id: 'standard', name: 'Standard mode', note: 'Vision only' },
                  { id: 'advanced', name: 'Advanced mode', note: 'Vision + Tavily research' },
                ].map((mode) => {
                  const selected = researchMode === mode.id
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setResearchMode(mode.id as 'standard' | 'advanced')
                        setResult(null)
                      }}
                      className={`rounded-[18px] border px-4 py-3 text-left transition ${
                        selected
                          ? 'border-[#0e0f0c] bg-[#0e0f0c] text-white'
                          : 'border-[#dedfd8] bg-[#f7f8f4] hover:border-[#0e0f0c]'
                      }`}
                    >
                      <div className="text-sm font-black">{mode.name}</div>
                      <div className={`mt-1 text-xs font-bold ${selected ? 'text-[#c6c8c0]' : 'text-[#50524e]'}`}>
                        {mode.note}
                      </div>
                    </button>
                  )
                })}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {GEMINI_MODELS.map((model) => {
                  const selected = geminiModel === model.id
                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => {
                        setGeminiModel(model.id)
                        setResult(null)
                      }}
                      className={`rounded-[18px] border px-4 py-3 text-left transition ${
                        selected
                          ? 'border-[#0e0f0c] bg-[#0e0f0c] text-white'
                          : 'border-[#dedfd8] bg-[#f7f8f4] hover:border-[#0e0f0c]'
                      }`}
                    >
                      <div className="text-sm font-black">{model.name}</div>
                      <div className={`mt-1 text-xs font-bold ${selected ? 'text-[#c6c8c0]' : 'text-[#50524e]'}`}>
                        {model.note}
                      </div>
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-black">Selected PDF</div>
                  <div className="mt-1 text-sm font-bold text-[#50524e]">
                    {activePdfName}
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={running || (sourceMode === 'existing' ? !selectedDeck : !uploadedPdf)}
                  className="h-12 px-6"
                >
                  {running ? <Loader2 className="size-4 animate-spin" /> : <BarChart3 className="size-4" />}
                  Run test
                </Button>
              </div>
            </div>
            {error ? (
              <div className="mt-3 flex gap-2 rounded-[16px] bg-[#fff1ee] px-4 py-3 text-sm font-bold text-[#8f241b]">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                {error}
              </div>
            ) : null}
          </form>
        </header>

        <section className="grid gap-5 xl:grid-cols-[minmax(420px,520px)_minmax(0,1fr)]">
          <Card className="overflow-hidden rounded-[28px]">
            <CardContent className="p-0">
              <div className="border-b border-[#dedfd8] p-5">
                <h2 className="text-2xl font-black">PDF source</h2>
                <p className="mt-1 text-sm font-bold text-[#50524e]">
                  Choose an existing deck or upload a temporary research PDF.
                </p>
              </div>
              <div className="space-y-4 p-4">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'existing', label: 'Existing deck' },
                    { id: 'upload', label: 'Upload PDF' },
                  ].map((item) => {
                    const selected = sourceMode === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSourceMode(item.id as 'existing' | 'upload')
                          setResult(null)
                        }}
                        className={`rounded-full px-4 py-3 text-sm font-black transition ${
                          selected ? 'bg-[#0e0f0c] text-white' : 'bg-[#f7f8f4] text-[#50524e]'
                        }`}
                      >
                        {item.label}
                      </button>
                    )
                  })}
                </div>

                {sourceMode === 'upload' ? (
                  <label className="block cursor-pointer rounded-[22px] border border-dashed border-[#b8bbb2] bg-[#f7f8f4] p-5">
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      className="sr-only"
                      onChange={(event) => {
                        setUploadedPdf(event.target.files?.[0] || null)
                        setResult(null)
                      }}
                    />
                    <div className="text-lg font-black">Upload research PDF</div>
                    <div className="mt-2 text-sm font-bold text-[#50524e]">
                      {uploadedPdf ? `${uploadedPdf.name} (${formatNumber(Math.round(uploadedPdf.size / 1024))} KB)` : 'Click to choose a PDF. Nothing is saved.'}
                    </div>
                  </label>
                ) : (
                  <div className="max-h-[560px] space-y-3 overflow-auto">
                    <div className="text-sm font-bold text-[#50524e]">
                      {loadingDecks ? 'Loading files...' : `${decks.length} PDF files available`}
                    </div>
                    {decks.map((deck) => {
                      const selected = deck.deck_id === selectedDeckId
                      return (
                        <button
                          key={deck.deck_id}
                          type="button"
                          onClick={() => {
                            setSelectedDeckId(deck.deck_id)
                            setResult(null)
                          }}
                          className={`w-full rounded-[22px] border p-4 text-left transition ${
                            selected
                              ? 'border-[#0e0f0c] bg-[#0e0f0c] text-white'
                              : 'border-[#dedfd8] bg-white hover:border-[#0e0f0c]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="truncate text-lg font-black">{deck.title}</div>
                              <div className={`mt-1 text-sm font-bold ${selected ? 'text-[#c6c8c0]' : 'text-[#50524e]'}`}>
                                {deck.pitch_file}
                              </div>
                            </div>
                            {selected ? <CheckCircle2 className="size-5 text-[#9fe870]" /> : null}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-hidden rounded-[28px]">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-4 border-b border-[#dedfd8] p-5">
                <div>
                  <h2 className="text-2xl font-black">Preview</h2>
                  <p className="mt-1 text-sm font-bold text-[#50524e]">
                    {activePdfName}
                  </p>
                </div>
                {activePreviewUrl ? (
                  <a
                    href={activePreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-[#d9dbd3] bg-white px-5 text-sm font-black shadow-sm"
                  >
                    <Eye className="size-4" />
                    Open
                  </a>
                ) : null}
              </div>
              {activePreviewUrl ? (
                <div className="bg-[#11120f] p-4">
                  <iframe
                    title={`${activePdfName} PDF preview`}
                    src={`${activePreviewUrl}#toolbar=0&navpanes=0&scrollbar=0`}
                    className="h-[560px] w-full rounded-[18px] border-0 bg-white"
                  />
                </div>
              ) : (
                <div className="grid h-[560px] place-items-center bg-[#f7f8f4] p-6">
                  <FileSearch className="size-10 text-[#50524e]" />
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {result ? (
          <>
            <section className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
              <div className="rounded-[24px] bg-[#0e0f0c] p-5 text-white">
                <div className="text-xs font-black uppercase text-[#a9aca3]">Score delta</div>
                <div className="mt-2 text-4xl font-black">
                  {Number(result.evaluation.comparison.score_delta).toFixed(1)}
                </div>
              </div>
              <div className="rounded-[24px] bg-[#e2f8d4] p-5">
                <div className="text-xs font-black uppercase text-[#173500]">Judges</div>
                <div className="mt-2 text-xl font-black">
                  {result.judges.map((judge) => judge.name.split(' ')[0]).join(', ')}
                </div>
              </div>
              <div className="rounded-[24px] bg-[#e2f8d4] p-5">
                <div className="text-xs font-black uppercase text-[#173500]">Gemini model</div>
                <div className="mt-2 text-xl font-black">{result.vision.model}</div>
              </div>
              <div className="rounded-[24px] bg-[#f7f8f4] p-5">
                <div className="text-xs font-black uppercase text-[#50524e]">Mode</div>
                <div className="mt-2 text-2xl font-black capitalize">{result.research_mode}</div>
              </div>
              <div className="rounded-[24px] bg-[#f7f8f4] p-5">
                <div className="text-xs font-black uppercase text-[#50524e]">Native parser</div>
                <div className="mt-2 text-3xl font-black">{formatMs(result.native.duration_ms)}</div>
              </div>
              <div className="rounded-[24px] bg-[#f7f8f4] p-5">
                <div className="text-xs font-black uppercase text-[#50524e]">
                  {result.research_mode === 'advanced' ? 'Vision + Tavily + scoring' : 'Vision + scoring'}
                </div>
                <div className="mt-2 text-3xl font-black">
                  {formatMs(result.vision.duration_ms + result.vision.research_duration_ms + result.evaluation.duration_ms)}
                </div>
              </div>
            </section>

            <section className="grid gap-5 xl:grid-cols-2">
              <JudgeMethodSection
                title="Native text through production judges"
                aggregate={result.evaluation.comparison.native}
                reports={result.evaluation.comparison.native_judges}
                metrics={result.rubric.metrics}
              />
              <JudgeMethodSection
                title="Gemini vision through production judges"
                aggregate={result.evaluation.comparison.vision}
                reports={result.evaluation.comparison.vision_judges}
                metrics={result.rubric.metrics}
              />
            </section>

            <Card className="overflow-hidden rounded-[28px]">
              <CardContent className="space-y-5 p-6">
                <div>
                  <h2 className="text-2xl font-black">Method differences</h2>
                  <p className="mt-1 text-sm font-bold text-[#50524e]">
                    {result.evaluation.comparison.routing_recommendation}
                  </p>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-[20px] bg-[#f7f8f4] p-4">
                    <div className="text-xs font-black uppercase text-[#50524e]">Material differences</div>
                    <ul className="mt-3 space-y-2 text-sm font-bold leading-6">
                      {result.evaluation.comparison.material_differences.map((item) => (
                        <li key={item}>- {item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-[20px] bg-[#f7f8f4] p-4">
                    <div className="text-xs font-black uppercase text-[#50524e]">What vision added</div>
                    <ul className="mt-3 space-y-2 text-sm font-bold leading-6">
                      {result.evaluation.comparison.what_vision_added.map((item) => (
                        <li key={item}>- {item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </CardContent>
            </Card>

            {result.vision.research ? (
              <ResearchSources research={result.vision.research} />
            ) : null}

            <section className="grid gap-5 xl:grid-cols-2">
              <SourcePanel
                title="Native parser source"
                subtitle={`${formatNumber(result.native.page_count)} pages from PDF text layer`}
                duration={result.native.duration_ms}
                stats={result.native.stats}
                preview={result.native.preview}
              />
              <SourcePanel
                title="Gemini vision source"
                subtitle={result.vision.analysis.summary}
                duration={result.vision.duration_ms}
                stats={result.vision.stats}
                preview={result.vision.preview}
              />
            </section>
          </>
        ) : null}
      </div>
    </div>
  )
}
