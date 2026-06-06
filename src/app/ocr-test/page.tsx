'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FileSearch,
  Hash,
  Loader2,
  Rows3,
  SplitSquareHorizontal,
  Type,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageLoader } from '@/components/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'

type ParserResult = {
  ok: boolean
  provider: string
  duration_ms: number
  page_count: number | null
  model?: string
  evaluation_text: string
  evaluation_text_truncated: boolean
  preview: string
  raw_preview?: string
  raw_truncated?: boolean
  truncated: boolean
  stats: {
    char_count: number
    word_count: number
    line_count: number
    unique_word_count: number
    avg_words_per_line: number
  }
  quality: {
    status: 'good' | 'weak' | 'failed'
    message: string
  }
  pages?: Array<{
    page_number: number
    char_count: number
    word_count: number
  }>
  error?: string
}

type ComparePayload = {
  deck_id: string
  generated_at: string
  comparison: {
    shared_unique_words: number
    deepseek_only_unique_words: number
    native_only_unique_words: number
    jaccard_similarity: number
  }
  parsers: {
    deepseek: ParserResult
    native: ParserResult
  }
}

type ExtractionEvaluation = {
  overall_score: number
  decision: string
  score_novelty: number
  score_usefulness: number
  score_team: number
  score_market: number
  score_traction: number
  score_financials: number
  score_story_design: number
  strengths: string
  concerns: string
  recommendations: string
  evidence_quality: string
  missing_information: string[]
}

type EvaluationComparisonPayload = {
  duration_ms: number
  model: string
  text_lengths: {
    deepseek_ocr: number
    native_parser: number
  }
  comparison: {
    deepseek_ocr: ExtractionEvaluation
    native_parser: ExtractionEvaluation
    score_delta: number
    material_differences: string[]
    extraction_recommendation: string
    production_routing_recommendation: string
  }
}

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

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return '-'
  return new Intl.NumberFormat().format(value)
}

function formatMs(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}s`
  return `${value}ms`
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string
  value: string
  detail?: string
  icon: LucideIcon
}) {
  return (
    <div className="rounded-[22px] bg-[#f7f8f4] p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs font-black uppercase tracking-normal text-[#50524e]">{label}</div>
        <Icon className="size-4 text-[#50524e]" />
      </div>
      <div className="mt-3 text-3xl font-black">{value}</div>
      {detail ? <div className="mt-1 text-sm font-bold text-[#50524e]">{detail}</div> : null}
    </div>
  )
}

function ParserPanel({ result }: { result: ParserResult }) {
  const [phase, setPhase] = useState<'clean' | 'raw'>('clean')
  const showRaw = Boolean(result.raw_preview)
  const activePreview = phase === 'raw' && showRaw ? result.raw_preview || '' : result.preview
  const activeTruncated = phase === 'raw' && showRaw ? result.raw_truncated : result.truncated

  return (
    <Card className="overflow-hidden rounded-[28px]">
      <CardContent className="p-0">
        <div className="border-b border-[#dedfd8] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                {result.ok ? (
                  <CheckCircle2 className="size-5 text-[#65c83f]" />
                ) : (
                  <AlertTriangle className="size-5 text-[#d0483d]" />
                )}
                <h2 className="text-2xl font-black">{result.provider}</h2>
              </div>
              {result.model ? (
                <div className="mt-1 text-sm font-bold text-[#50524e]">{result.model}</div>
              ) : null}
            </div>
            <div className="rounded-full bg-[#0e0f0c] px-4 py-2 text-sm font-black text-white">
              {formatMs(result.duration_ms)}
            </div>
          </div>

          {result.error ? (
            <div className="mt-5 rounded-[18px] bg-[#fff1ee] p-4 text-sm font-bold text-[#8f241b]">
              {result.error}
            </div>
          ) : null}
          <div
            className={`mt-5 rounded-[18px] p-4 text-sm font-bold ${
              result.quality.status === 'good'
                ? 'bg-[#ecfbdf] text-[#173500]'
                : result.quality.status === 'weak'
                  ? 'bg-[#fff7dd] text-[#694900]'
                  : 'bg-[#fff1ee] text-[#8f241b]'
            }`}
          >
            {result.quality.message}
          </div>
        </div>

        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Pages" value={formatNumber(result.page_count)} icon={FileSearch} />
          <MetricCard label="Characters" value={formatNumber(result.stats.char_count)} icon={Hash} />
          <MetricCard label="Words" value={formatNumber(result.stats.word_count)} icon={Type} />
          <MetricCard label="Lines" value={formatNumber(result.stats.line_count)} icon={Rows3} />
        </div>

        <div className="px-5 pb-5">
          <div className="rounded-[22px] bg-[#0e0f0c] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm font-black text-[#9fe870]">
              <div className="flex items-center gap-2">
                <span>Extracted result</span>
                {showRaw ? (
                  <span className="rounded-full bg-[#20231d] px-3 py-1 text-xs text-[#c6c8c0]">
                    {phase === 'raw' ? 'Raw grounding' : 'Clean text'}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                {showRaw ? (
                  <div className="rounded-full bg-[#20231d] p-1">
                    <button
                      type="button"
                      onClick={() => setPhase('clean')}
                      className={`rounded-full px-3 py-1 text-xs font-black ${
                        phase === 'clean' ? 'bg-[#9fe870] text-[#173500]' : 'text-[#c6c8c0]'
                      }`}
                    >
                      Clean
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhase('raw')}
                      className={`rounded-full px-3 py-1 text-xs font-black ${
                        phase === 'raw' ? 'bg-[#9fe870] text-[#173500]' : 'text-[#c6c8c0]'
                      }`}
                    >
                      Raw
                    </button>
                  </div>
                ) : null}
                {activeTruncated ? <span>Preview truncated</span> : <span>Full preview</span>}
              </div>
            </div>
            <pre className="max-h-[520px] overflow-auto whitespace-pre-wrap rounded-[16px] bg-[#171914] p-4 text-sm font-semibold leading-6 text-[#f7f8f4]">
              {activePreview || 'No text returned.'}
            </pre>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function ScoreGrid({ evaluation }: { evaluation: ExtractionEvaluation }) {
  const scores = [
    ['Novelty', evaluation.score_novelty],
    ['Usefulness', evaluation.score_usefulness],
    ['Team', evaluation.score_team],
    ['Market', evaluation.score_market],
    ['Traction', evaluation.score_traction],
    ['Financials', evaluation.score_financials],
    ['Story/design', evaluation.score_story_design],
  ]

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {scores.map(([label, value]) => (
        <div key={label} className="rounded-[16px] bg-[#f7f8f4] p-3">
          <div className="flex items-center justify-between gap-3 text-sm font-black">
            <span>{label}</span>
            <span>{Number(value).toFixed(1)}</span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-[#e1e4dc]">
            <div
              className="h-2 rounded-full bg-[#9fe870]"
              style={{ width: `${Math.max(0, Math.min(100, (Number(value) / 7) * 100))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

function EvaluationReportCard({
  title,
  evaluation,
}: {
  title: string
  evaluation: ExtractionEvaluation
}) {
  return (
    <Card className="overflow-hidden rounded-[28px]">
      <CardContent className="p-0">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#dedfd8] p-6">
          <div>
            <h3 className="text-2xl font-black">{title}</h3>
            <p className="mt-1 text-sm font-bold text-[#50524e]">{evaluation.evidence_quality}</p>
          </div>
          <div className="rounded-[20px] bg-[#0e0f0c] px-5 py-4 text-white">
            <div className="text-xs font-black uppercase text-[#a9aca3]">Score</div>
            <div className="text-4xl font-black">{Number(evaluation.overall_score).toFixed(1)}</div>
            <div className="mt-1 text-sm font-black text-[#9fe870]">{evaluation.decision}</div>
          </div>
        </div>

        <div className="space-y-5 p-6">
          <ScoreGrid evaluation={evaluation} />

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-[20px] bg-[#f7f8f4] p-4">
              <div className="text-xs font-black uppercase text-[#50524e]">Strengths</div>
              <p className="mt-2 text-sm font-bold leading-6">{evaluation.strengths}</p>
            </div>
            <div className="rounded-[20px] bg-[#f7f8f4] p-4">
              <div className="text-xs font-black uppercase text-[#50524e]">Concerns</div>
              <p className="mt-2 text-sm font-bold leading-6">{evaluation.concerns}</p>
            </div>
            <div className="rounded-[20px] bg-[#f7f8f4] p-4">
              <div className="text-xs font-black uppercase text-[#50524e]">Recommendations</div>
              <p className="mt-2 text-sm font-bold leading-6">{evaluation.recommendations}</p>
            </div>
          </div>

          {evaluation.missing_information?.length ? (
            <div className="rounded-[20px] border border-[#dedfd8] bg-white p-4">
              <div className="text-xs font-black uppercase text-[#50524e]">Missing information</div>
              <div className="mt-3 flex flex-wrap gap-2">
                {evaluation.missing_information.map((item) => (
                  <span key={item} className="rounded-full bg-[#f7f8f4] px-3 py-1 text-xs font-black">
                    {item}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}

export default function OcrTestPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin', 'user', 'entrepreneur'])
  const [decks, setDecks] = useState<DeckOption[]>([])
  const [selectedDeckId, setSelectedDeckId] = useState('')
  const [loadingDecks, setLoadingDecks] = useState(false)
  const [loading, setLoading] = useState(false)
  const [evaluating, setEvaluating] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ComparePayload | null>(null)
  const [evaluationComparison, setEvaluationComparison] = useState<EvaluationComparisonPayload | null>(null)

  useEffect(() => {
    if (!authorized) return

    const loadDecks = async () => {
      setLoadingDecks(true)
      try {
        const response = await authFetch('/api/ocr/decks')
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload.error || 'Failed to load PDF decks')
        }
        const nextDecks = payload.data || []
        setDecks(nextDecks)
        if (nextDecks.length > 0) {
          setSelectedDeckId(nextDecks[0].deck_id)
        }
      } catch (caughtError) {
        setError(caughtError instanceof Error ? caughtError.message : 'Failed to load PDF decks')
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

  const summary = useMemo(() => {
    if (!result) return null

    const deepseek = result.parsers.deepseek
    const native = result.parsers.native
    const wordDelta = deepseek.stats.word_count - native.stats.word_count
    const charDelta = deepseek.stats.char_count - native.stats.char_count

    return {
      wordDelta,
      charDelta,
      faster:
        deepseek.ok && native.ok
          ? deepseek.duration_ms <= native.duration_ms
            ? 'DeepSeek OCR'
            : 'Native parser'
          : 'Incomplete',
    }
  }, [result])

  const runComparison = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedDeck) {
      setError('Choose a PDF deck first.')
      return
    }

    setLoading(true)
    setError('')

    try {
      const response = await authFetch('/api/ocr/compare', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ deck_id: selectedDeck.deck_id }),
      })

      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.error || 'Comparison failed')
      }

      setResult(payload)
      setEvaluationComparison(null)
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Comparison failed')
      setResult(null)
    } finally {
      setLoading(false)
    }
  }

  const runEvaluationComparison = async () => {
    if (!result) {
      setError('Run extraction comparison first.')
      return
    }

    setEvaluating(true)
    setError('')

    try {
      const response = await authFetch('/api/ocr/evaluate-comparison', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          deepseek_text: result.parsers.deepseek.evaluation_text,
          native_text: result.parsers.native.evaluation_text,
        }),
      })

      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.error || 'Evaluation comparison failed')
      }

      setEvaluationComparison(payload)
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Evaluation comparison failed')
      setEvaluationComparison(null)
    } finally {
      setEvaluating(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening OCR test" />
  }

  if (!authorized) {
    return null
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-8 text-[#0e0f0c]">
      <div className="mx-auto w-full max-w-[1720px] space-y-6">
        <header className="grid gap-5 rounded-[32px] bg-[#0e0f0c] p-7 text-white lg:grid-cols-[minmax(0,1fr)_minmax(520px,640px)] lg:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#1f211c] px-4 py-2 text-sm font-black text-[#9fe870]">
              <SplitSquareHorizontal className="size-4" />
              PDF extraction lab
            </div>
            <h1 className="max-w-3xl text-5xl font-black tracking-normal md:text-6xl">
              Compare OCR against native PDF text.
            </h1>
            <p className="mt-4 max-w-3xl text-base font-semibold leading-7 text-[#c6c8c0]">
              Run DeepSeek-OCR on Modal and the normal text parser against the same deck file. This page does not save
              the comparison result.
            </p>
          </div>

          <form onSubmit={runComparison} className="rounded-[24px] bg-white p-4 text-[#0e0f0c]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-black">Selected PDF</div>
                <div className="mt-1 text-sm font-bold text-[#50524e]">
                  {selectedDeck ? `${selectedDeck.title} - ${selectedDeck.pitch_file}` : 'No deck selected'}
                </div>
              </div>
              <Button type="submit" disabled={loading || !selectedDeck} className="h-12 px-6">
                {loading ? <Loader2 className="size-4 animate-spin" /> : <FileSearch className="size-4" />}
                Run comparison
              </Button>
            </div>
            {error ? (
              <div className="mt-3 rounded-[16px] bg-[#fff1ee] px-4 py-3 text-sm font-bold text-[#8f241b]">
                {error}
              </div>
            ) : null}
          </form>
        </header>

        <section className="grid gap-5 xl:grid-cols-[minmax(420px,520px)_minmax(0,1fr)]">
          <Card className="overflow-hidden rounded-[28px]">
            <CardContent className="p-0">
              <div className="border-b border-[#dedfd8] p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-black">Choose a PDF</h2>
                    <p className="mt-1 text-sm font-bold text-[#50524e]">
                      Select the exact pitch file before comparing extraction quality.
                    </p>
                  </div>
                  <div className="rounded-full bg-[#e2f8d4] px-4 py-2 text-sm font-black text-[#173500]">
                    {loadingDecks ? 'Loading' : `${decks.length} files`}
                  </div>
                </div>
              </div>

              <div className="max-h-[620px] space-y-3 overflow-auto p-4">
                {decks.length === 0 && !loadingDecks ? (
                  <div className="rounded-[20px] bg-[#f7f8f4] p-5 text-sm font-bold text-[#50524e]">
                    No PDF decks are available for this account.
                  </div>
                ) : null}

                {decks.map((deck) => {
                  const selected = deck.deck_id === selectedDeckId
                  return (
                    <button
                      key={deck.deck_id}
                      type="button"
                      onClick={() => {
                        setSelectedDeckId(deck.deck_id)
                        setResult(null)
                        setEvaluationComparison(null)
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
                        <div className={`rounded-full px-3 py-1 text-xs font-black ${selected ? 'bg-[#9fe870] text-[#173500]' : 'bg-[#f7f8f4] text-[#50524e]'}`}>
                          {deck.request_type}
                        </div>
                      </div>
                      <div className={`mt-3 flex flex-wrap items-center gap-2 text-xs font-black ${selected ? 'text-[#c6c8c0]' : 'text-[#50524e]'}`}>
                        <span>{deck.status}</span>
                        {deck.track ? <span>{deck.track}</span> : null}
                        <span>{new Date(deck.created_at).toLocaleDateString()}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-hidden rounded-[28px]">
            <CardContent className="p-0">
              <div className="grid gap-4 border-b border-[#dedfd8] p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                <div>
                  <h2 className="text-2xl font-black">Preview</h2>
                  <p className="mt-1 text-sm font-bold text-[#50524e]">
                    {selectedDeck ? `${selectedDeck.title} - ${selectedDeck.pitch_file}` : 'Choose a PDF to preview it.'}
                  </p>
                </div>
                {selectedDeck ? (
                  <a
                    href={selectedDeck.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center justify-center rounded-full border border-[#d9dbd3] bg-white px-5 text-sm font-black shadow-sm"
                  >
                    Open file
                  </a>
                ) : null}
              </div>

              {selectedDeck ? (
                <div className="bg-[#11120f] p-4">
                  <iframe
                    title={`${selectedDeck.title} PDF preview`}
                    src={`${selectedDeck.file_url}#toolbar=0&navpanes=0&scrollbar=0`}
                    className="h-[560px] w-full rounded-[18px] border-0 bg-white"
                  />
                </div>
              ) : (
                <div className="grid h-[560px] place-items-center bg-[#f7f8f4] p-6">
                  <div className="text-center">
                    <FileSearch className="mx-auto size-10 text-[#50524e]" />
                    <div className="mt-3 text-lg font-black">No PDF selected</div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {result && summary ? (
          <>
            <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
              <MetricCard
                label="DeepSeek words"
                value={formatNumber(result.parsers.deepseek.stats.word_count)}
                detail={result.parsers.deepseek.ok ? 'OCR output' : 'Failed'}
                icon={Type}
              />
              <MetricCard
                label="Native words"
                value={formatNumber(result.parsers.native.stats.word_count)}
                detail={result.parsers.native.ok ? 'PDF text layer' : 'Failed'}
                icon={Type}
              />
              <MetricCard
                label="Word delta"
                value={formatNumber(summary.wordDelta)}
                detail="DeepSeek minus native"
                icon={SplitSquareHorizontal}
              />
              <MetricCard
                label="Char delta"
                value={formatNumber(summary.charDelta)}
                detail="DeepSeek minus native"
                icon={Hash}
              />
              <MetricCard
                label="Overlap"
                value={`${Math.round(result.comparison.jaccard_similarity * 100)}%`}
                detail={`${formatNumber(result.comparison.shared_unique_words)} shared terms`}
                icon={Rows3}
              />
              <MetricCard label="Faster" value={summary.faster} detail="End-to-end" icon={Clock3} />
            </section>

            <section className="grid gap-5 xl:grid-cols-2">
              <ParserPanel result={result.parsers.deepseek} />
              <ParserPanel result={result.parsers.native} />
            </section>

            <Card className="overflow-hidden rounded-[28px]">
              <CardContent className="grid gap-5 p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                <div>
                  <h2 className="text-2xl font-black">Evaluate both extraction outputs</h2>
                  <p className="mt-2 max-w-4xl text-sm font-bold leading-6 text-[#50524e]">
                    Uses DeepSeek API to evaluate the pitch once from the OCR text and once from the native parser text.
                    This is diagnostic only and does not save evaluations.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs font-black text-[#50524e]">
                    <span className="rounded-full bg-[#f7f8f4] px-3 py-1">
                      OCR text {formatNumber(result.parsers.deepseek.evaluation_text.length)} chars
                    </span>
                    <span className="rounded-full bg-[#f7f8f4] px-3 py-1">
                      Native text {formatNumber(result.parsers.native.evaluation_text.length)} chars
                    </span>
                    {result.parsers.deepseek.evaluation_text_truncated || result.parsers.native.evaluation_text_truncated ? (
                      <span className="rounded-full bg-[#fff7dd] px-3 py-1 text-[#694900]">
                        Long text was capped for the LLM prompt
                      </span>
                    ) : null}
                  </div>
                </div>
                <Button
                  type="button"
                  disabled={evaluating}
                  onClick={runEvaluationComparison}
                  className="h-12 px-6"
                >
                  {evaluating ? <Loader2 className="size-4 animate-spin" /> : <SplitSquareHorizontal className="size-4" />}
                  Compare reports
                </Button>
              </CardContent>
            </Card>

            {evaluationComparison ? (
              <section className="space-y-5">
                <Card className="overflow-hidden rounded-[28px]">
                  <CardContent className="p-6">
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px_220px] lg:items-center">
                      <div>
                        <h2 className="text-2xl font-black">Report difference</h2>
                        <p className="mt-1 text-sm font-bold text-[#50524e]">
                          DeepSeek API evaluation completed in {formatMs(evaluationComparison.duration_ms)}.
                        </p>
                      </div>
                      <div className="rounded-[20px] bg-[#0e0f0c] p-4 text-white">
                        <div className="text-xs font-black uppercase text-[#a9aca3]">Score delta</div>
                        <div className="mt-1 text-4xl font-black">
                          {Number(evaluationComparison.comparison.score_delta).toFixed(1)}
                        </div>
                      </div>
                      <div className="rounded-[20px] bg-[#e2f8d4] p-4 text-[#173500]">
                        <div className="text-xs font-black uppercase">Model</div>
                        <div className="mt-1 text-lg font-black">{evaluationComparison.model}</div>
                      </div>
                    </div>

                    <div className="mt-5 grid gap-4 lg:grid-cols-2">
                      <div className="rounded-[20px] bg-[#f7f8f4] p-4">
                        <div className="text-xs font-black uppercase text-[#50524e]">Extraction recommendation</div>
                        <p className="mt-2 text-sm font-bold leading-6">
                          {evaluationComparison.comparison.extraction_recommendation}
                        </p>
                      </div>
                      <div className="rounded-[20px] bg-[#f7f8f4] p-4">
                        <div className="text-xs font-black uppercase text-[#50524e]">Production routing</div>
                        <p className="mt-2 text-sm font-bold leading-6">
                          {evaluationComparison.comparison.production_routing_recommendation}
                        </p>
                      </div>
                    </div>

                    {evaluationComparison.comparison.material_differences?.length ? (
                      <div className="mt-5 rounded-[20px] border border-[#dedfd8] bg-white p-4">
                        <div className="text-xs font-black uppercase text-[#50524e]">Material differences</div>
                        <ul className="mt-3 space-y-2 text-sm font-bold leading-6">
                          {evaluationComparison.comparison.material_differences.map((difference) => (
                            <li key={difference}>- {difference}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <section className="grid gap-5 xl:grid-cols-2">
                  <EvaluationReportCard
                    title="Report from DeepSeek-OCR text"
                    evaluation={evaluationComparison.comparison.deepseek_ocr}
                  />
                  <EvaluationReportCard
                    title="Report from native parser text"
                    evaluation={evaluationComparison.comparison.native_parser}
                  />
                </section>
              </section>
            ) : null}

            {result.parsers.deepseek.pages?.length ? (
              <Card className="overflow-hidden rounded-[28px]">
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-2xl font-black">DeepSeek page stats</h2>
                      <p className="mt-1 text-sm font-bold text-[#50524e]">
                        Page-level OCR density from the Modal result.
                      </p>
                    </div>
                    <div className="rounded-full bg-[#e2f8d4] px-4 py-2 text-sm font-black text-[#173500]">
                      {result.parsers.deepseek.pages.length} pages
                    </div>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                    {result.parsers.deepseek.pages.map((page) => (
                      <div key={page.page_number} className="rounded-[20px] border border-[#dedfd8] bg-white p-4">
                        <div className="text-xs font-black uppercase text-[#50524e]">Page {page.page_number}</div>
                        <div className="mt-2 text-2xl font-black">{formatNumber(page.word_count)}</div>
                        <div className="text-sm font-bold text-[#50524e]">
                          {formatNumber(page.char_count)} characters
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </>
        ) : (
          <Card className="rounded-[28px]">
            <CardContent className="grid gap-4 p-7 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
              <div className="grid size-14 place-items-center rounded-full bg-[#e2f8d4]">
                <FileSearch className="size-7 text-[#173500]" />
              </div>
              <div>
                <h2 className="text-2xl font-black">Ready for a PDF deck</h2>
                <p className="mt-1 text-sm font-bold leading-6 text-[#50524e]">
                  Use an existing deck ID from a PDF submission. The comparison runs live and does not update stored
                  evaluation text.
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
