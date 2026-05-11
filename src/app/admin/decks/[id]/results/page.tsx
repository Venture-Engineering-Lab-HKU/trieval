'use client'

import { useState, useEffect, use, useMemo, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  RefreshCw,
  RotateCcw,
  UsersRound,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import type { EvaluationMetric, LLMProvider } from '@/lib/types'
import { isKnownLLMProvider } from '@/lib/llm-providers'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'

// ─── Types ───────────────────────────────────────────────────────────────────

interface EvaluationWithJudge {
  evaluation_id: string
  score_novelty?: number
  score_usefulness?: number
  score_team?: number
  score_market?: number
  score_traction?: number
  score_financials?: number
  score_story_design?: number
  criterion_scores?: Record<string, number>
  metrics_config?: EvaluationMetric[]
  prompt_used?: string
  llm_model?: string
  overall_score: number
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
  comments?: string | null
  rejection_reasons?: string[]
  recommend_vote?: 'Y' | 'N'
  pass_fail: boolean
  duration_sec?: number
  assignments: {
    judges: {
      name: string
      judge_id: string
      personality?: string
      expertise?: string
      years_in_vc?: number
      title?: string
      firm?: string
    }
  }
}

type AgentReviewerEvaluation = {
  reviewer_evaluation_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: {
    judge_id?: string
    name?: string
    personality?: string
    expertise?: string
    years_in_vc?: number
    title?: string
    firm?: string
  } | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  rejection_reasons?: string[] | null
  pros?: string[] | null
  cons?: string[] | null
  recommendations?: string[] | null
  prompt_used?: string | null
  created_at: string
  judges?: {
    judge_id: string
    name: string
    personality?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    title?: string | null
    firm?: string | null
  } | Array<{
    judge_id: string
    name: string
    personality?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    title?: string | null
    firm?: string | null
  }> | null
}

type AgentReport = {
  report_id: string
  created_at: string
  evaluation_jobs?: {
    prompt_snapshot?: string | null
    model_snapshot?: { reviewer?: string } | null
    rubric_snapshot?: { metrics?: EvaluationMetric[]; rejection_reasons?: string[] } | null
  } | Array<{
    prompt_snapshot?: string | null
    model_snapshot?: { reviewer?: string } | null
    rubric_snapshot?: { metrics?: EvaluationMetric[]; rejection_reasons?: string[] } | null
  }> | null
  reviewer_evaluations?: AgentReviewerEvaluation[] | null
}

interface AssignmentWithJudgeLite {
  assignment_id: string
  status: 'pending' | 'completed' | 'failed'
  assignment_type?: 'ai' | 'human' | null
  judges?: { judge_id: string; name?: string; title?: string; firm?: string } | null
}

interface DeckWithTeam {
  deck_id: string
  version: string
  status: string
  file_url?: string
  extracted_text?: string
  teams: { team_name: string }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function joinFeedback(value: string[] | null | undefined): string {
  return Array.isArray(value) ? value.filter(Boolean).join('. ') : ''
}

function mapAgentReviewerToEvaluation(reviewer: AgentReviewerEvaluation, report: AgentReport): EvaluationWithJudge {
  const systemJudge = asOne(reviewer.judges)
  const job = asOne(report.evaluation_jobs)
  const snapshot = reviewer.judge_snapshot || {}
  const judgeId = systemJudge?.judge_id || reviewer.judge_id || (reviewer.custom_judge_id ? `custom:${reviewer.custom_judge_id}` : snapshot.judge_id || '')
  const judgeName = systemJudge?.name || snapshot.name || 'Agent reviewer'

  return {
    evaluation_id: reviewer.reviewer_evaluation_id,
    criterion_scores: reviewer.criterion_scores || {},
    metrics_config: job?.rubric_snapshot?.metrics || [],
    prompt_used: reviewer.prompt_used || job?.prompt_snapshot || undefined,
    llm_model: job?.model_snapshot?.reviewer || 'agent-reviewer',
    overall_score: Number(reviewer.overall_score || 0),
    feedback_pros: joinFeedback(reviewer.pros),
    feedback_cons: joinFeedback(reviewer.cons),
    feedback_recommendations: joinFeedback(reviewer.recommendations),
    comments: reviewer.comments,
    rejection_reasons: reviewer.rejection_reasons || [],
    recommend_vote: reviewer.recommend_vote || (reviewer.pass_fail ? 'Y' : 'N'),
    pass_fail: reviewer.pass_fail,
    assignments: {
      judges: {
        judge_id: judgeId,
        name: judgeName,
        personality: systemJudge?.personality || snapshot.personality,
        expertise: systemJudge?.expertise || snapshot.expertise,
        years_in_vc: systemJudge?.years_in_vc || snapshot.years_in_vc,
        title: systemJudge?.title || snapshot.title,
        firm: systemJudge?.firm || snapshot.firm,
      },
    },
  }
}

function getDisplayScores(evaluation: EvaluationWithJudge): Record<string, number> {
  if (evaluation.criterion_scores && Object.keys(evaluation.criterion_scores).length > 0) {
    return evaluation.criterion_scores
  }
  const legacy: Record<string, number> = {}
  if (evaluation.score_novelty) legacy['novelty'] = evaluation.score_novelty
  if (evaluation.score_usefulness) legacy['usefulness'] = evaluation.score_usefulness
  if (evaluation.score_team) legacy['team'] = evaluation.score_team
  if (evaluation.score_market) legacy['market'] = evaluation.score_market
  if (evaluation.score_traction) legacy['traction'] = evaluation.score_traction
  if (evaluation.score_financials) legacy['financials'] = evaluation.score_financials
  if (evaluation.score_story_design) legacy['presentation'] = evaluation.score_story_design
  return legacy
}

function getScaleMax(evaluation: EvaluationWithJudge): number {
  if (evaluation.metrics_config && evaluation.metrics_config.length > 0) {
    return Math.max(...evaluation.metrics_config.map((m) => m.max_score ?? 10))
  }
  if (evaluation.criterion_scores && Object.keys(evaluation.criterion_scores).length > 0) return 10
  return 7
}

function formatScore(score?: number | null) {
  return score === null || score === undefined ? '—' : score.toFixed(1)
}

function getCriterionRows(scores: Record<string, number> | null | undefined) {
  return Object.entries(scores || {})
    .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => b[1] - a[1])
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ScoreDonut({
  score,
  scaleMax = 10,
  sizeClassName,
  valueClassName,
  dark = false,
}: {
  score: number
  scaleMax?: number
  sizeClassName: string
  valueClassName: string
  dark?: boolean
}) {
  const degrees = Math.min(360, Math.max(0, (score / scaleMax) * 360))
  const innerBg = dark ? 'bg-[#0e0f0c]' : 'bg-white'
  const innerText = dark ? 'text-white' : 'text-[#0e0f0c]'
  const trackColor = dark ? 'rgba(255,255,255,0.10)' : 'rgba(14,15,12,0.08)'

  return (
    <div
      className={`grid place-items-center rounded-full ${sizeClassName}`}
      style={{ background: `conic-gradient(#9fe870 0deg ${degrees}deg, ${trackColor} ${degrees}deg 360deg)` }}
    >
      <div className={`grid size-[72%] place-items-center rounded-full ${innerBg}`}>
        <div className={`font-black leading-none ${valueClassName} ${innerText}`}>{score.toFixed(1)}</div>
      </div>
    </div>
  )
}

function OverviewMetric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-[16px] bg-[#fbfcf8] px-4 py-3">
      <div className="min-w-0">
        <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
        {detail ? <div className="mt-0.5 truncate text-xs font-bold text-[#454745]">{detail}</div> : null}
      </div>
      <div className="max-w-[55%] truncate text-xl font-black leading-none text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function MetricSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white p-3">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-1 truncate text-sm font-black capitalize text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function EvaluationSummaryBar({ evaluation }: { evaluation: EvaluationWithJudge }) {
  const scores = getDisplayScores(evaluation)
  const rows = getCriterionRows(scores)
  const strongest = rows[0]
  const weakest = rows[rows.length - 1]
  const average = rows.length ? rows.reduce((sum, [, v]) => sum + v, 0) / rows.length : null

  return (
    <section className="mb-4 rounded-[22px] bg-[#fbfcf8] p-4">
      <div className="text-xs font-black uppercase text-[#454745]">Evaluation summary</div>
      <div className="mt-3 grid gap-2 md:grid-cols-4">
        <MetricSummary label="Decision" value={evaluation.pass_fail ? 'Recommended' : 'Not recommended'} />
        <MetricSummary label="Criteria avg" value={formatScore(average)} />
        <MetricSummary label="Strongest signal" value={strongest ? strongest[0].replace(/_/g, ' ') : '—'} />
        <MetricSummary label="Needs review" value={weakest ? weakest[0].replace(/_/g, ' ') : '—'} />
      </div>
    </section>
  )
}

function OverallScorePanel({ evaluation }: { evaluation: EvaluationWithJudge }) {
  const scaleMax = getScaleMax(evaluation)
  const judge = evaluation.assignments?.judges

  return (
    <div className="rounded-[28px] bg-[#0e0f0c] p-6 text-white">
      <div className="text-sm font-black text-white/55">Overall score</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut
          score={evaluation.overall_score}
          scaleMax={scaleMax}
          sizeClassName="size-40"
          valueClassName="text-4xl"
          dark
        />
      </div>
      <div className="mt-5 flex items-center gap-2">
        <Badge
          className={`rounded-full font-black ${
            evaluation.pass_fail
              ? 'bg-[#9fe870] text-[#163300] hover:bg-[#9fe870]'
              : 'bg-white/10 text-white hover:bg-white/10'
          }`}
        >
          {evaluation.pass_fail ? 'Recommended' : 'Not recommended'}
        </Badge>
        <Badge className="rounded-full bg-white/10 font-black text-white hover:bg-white/10">
          Vote: {evaluation.recommend_vote || (evaluation.pass_fail ? 'Y' : 'N')}
        </Badge>
      </div>
      <div className="mt-5 space-y-2 text-sm font-bold text-white/65">
        <div className="flex items-center gap-2">
          <UsersRound className="size-4" />
          <span>{judge?.name || 'Unknown judge'}</span>
        </div>
        {judge?.title && <div>{judge.title}{judge.firm ? ` · ${judge.firm}` : ''}</div>}
        {judge?.years_in_vc && <div>{judge.years_in_vc} yrs in VC</div>}
        {evaluation.duration_sec && (
          <div>{Math.round(evaluation.duration_sec / 60)} min</div>
        )}
        {evaluation.llm_model && (
          <div className="truncate text-xs">{evaluation.llm_model}</div>
        )}
        {judge?.personality && (
          <div className="text-xs">{judge.personality}</div>
        )}
      </div>
    </div>
  )
}

function CriteriaOverview({ evaluation }: { evaluation: EvaluationWithJudge }) {
  const scores = getDisplayScores(evaluation)
  const scaleMax = getScaleMax(evaluation)
  const rows = getCriterionRows(scores).slice(0, 6)

  if (rows.length === 0) {
    return (
      <div className="rounded-[24px] bg-[#fbfcf8] p-5">
        <div className="text-sm font-black text-[#454745]">Criteria scores</div>
        <p className="mt-2 text-sm font-semibold text-[#454745]">No criterion breakdown available for this report.</p>
      </div>
    )
  }

  return (
    <div className="rounded-[24px] bg-[#fbfcf8] p-5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-black text-[#454745]">Criteria scores</div>
        <div className="text-xs font-bold text-[#454745]">out of {scaleMax}</div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-h-24 items-center gap-3 rounded-[18px] bg-white p-4">
            <ScoreDonut score={value} scaleMax={scaleMax} sizeClassName="size-16 shrink-0" valueClassName="text-base" />
            <div className="min-w-0">
              <div className="truncate text-sm font-black capitalize text-[#0e0f0c]">
                {label.replace(/_/g, ' ')}
              </div>
              <div className="mt-0.5 text-xs font-bold text-[#454745]">
                {value >= 7 ? 'Strong signal' : value >= 5 ? 'Moderate signal' : 'Needs review'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ReportText({ title, value }: { title: string; value?: string | null }) {
  return (
    <section className="min-h-36 rounded-[22px] bg-[#fbfcf8] p-5">
      <div className="text-xs font-black uppercase text-[#454745]">{title}</div>
      <p className="mt-3 text-sm font-semibold leading-6 text-[#0e0f0c]">
        {value || 'No details provided.'}
      </p>
    </section>
  )
}

function PromptModal({
  judge,
  content,
  onClose,
}: {
  judge: string
  content: string
  onClose: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ background: 'rgba(14,15,12,0.55)', backdropFilter: 'blur(6px)' }}
    >
      <div className="relative flex max-h-[88vh] w-full max-w-[720px] flex-col overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
        <div className="flex items-center justify-between border-b border-[rgba(14,15,12,0.10)] px-6 py-4">
          <div>
            <h3 className="text-xl font-black">Prompt used</h3>
            {judge && <p className="mt-0.5 text-sm font-semibold text-[#454745]">{judge}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigator.clipboard.writeText(content)}
              className="rounded-full font-black"
            >
              <Copy className="size-4" />
              Copy
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="grid size-9 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5]"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <pre className="whitespace-pre-wrap break-words rounded-[18px] bg-[#fbfcf8] p-5 text-xs font-semibold leading-relaxed text-[#0e0f0c]">
            {content}
          </pre>
        </div>
      </div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['super_admin'])
  const searchParams = useSearchParams()
  const autoGenerateRequested = searchParams.get('auto_generate') === '1'
  const autoGenerateTriggeredRef = useRef(false)
  const defaultProviderLoadedRef = useRef(false)

  const [deck, setDeck] = useState<DeckWithTeam | null>(null)
  const [evaluations, setEvaluations] = useState<EvaluationWithJudge[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [reEvaluating, setReEvaluating] = useState(false)
  const [selectedLLMProvider, setSelectedLLMProvider] = useState<LLMProvider>('openai-gpt4')
  const [assignmentCount, setAssignmentCount] = useState(0)
  const [pendingAiAssignmentCount, setPendingAiAssignmentCount] = useState(0)
  const [failedAssignments, setFailedAssignments] = useState<AssignmentWithJudgeLite[]>([])
  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | null>(null)
  const [showPromptModal, setShowPromptModal] = useState(false)
  const [promptContent, setPromptContent] = useState('')
  const [promptJudge, setPromptJudge] = useState('')

  const selectedEvaluation = useMemo(
    () => evaluations.find((e) => e.evaluation_id === selectedEvaluationId) || evaluations[0] || null,
    [evaluations, selectedEvaluationId]
  )

  const versionSummary = useMemo(() => {
    const passCount = evaluations.filter((e) => e.pass_fail).length
    const avgScore = evaluations.length
      ? evaluations.reduce((sum, e) => sum + e.overall_score, 0) / evaluations.length
      : null
    return {
      count: evaluations.length,
      avgScore,
      passCount,
      passRate: evaluations.length ? `${passCount}/${evaluations.length}` : '—',
      passPercent: evaluations.length ? `${Math.round((passCount / evaluations.length) * 100)}%` : '—',
    }
  }, [evaluations])

  const fetchResults = async () => {
    try {
      const { data: deckData, error: deckError } = await supabase
        .from('decks')
        .select('*, teams(team_name)')
        .eq('deck_id', resolvedParams.id)
        .single()

      if (deckError) throw deckError

      setDeck({
        ...deckData,
        teams: Array.isArray(deckData.teams) ? deckData.teams[0] : deckData.teams,
      })

      const { data: evaluationsData } = await supabase
        .from('evaluations')
        .select(`
          *,
          assignments!inner (
            assignment_id,
            judges (judge_id, name, title, firm, years_in_vc, expertise, personality)
          )
        `)
        .eq('assignments.deck_id', resolvedParams.id)

      const legacyEvaluations = (evaluationsData || []) as EvaluationWithJudge[]

      const { data: agentReportsData } = await supabase
        .from('evaluation_reports')
        .select(`
          report_id,
          created_at,
          evaluation_jobs (prompt_snapshot, model_snapshot, rubric_snapshot),
          reviewer_evaluations (
            reviewer_evaluation_id,
            judge_id,
            custom_judge_id,
            judge_snapshot,
            overall_score,
            pass_fail,
            recommend_vote,
            criterion_scores,
            comments,
            rejection_reasons,
            pros,
            cons,
            recommendations,
            prompt_used,
            created_at,
            judges (judge_id, name, title, firm, years_in_vc, expertise, personality)
          )
        `)
        .eq('deck_id', resolvedParams.id)
        .order('created_at', { ascending: false })

      const agentEvaluations = ((agentReportsData || []) as AgentReport[]).flatMap((report) =>
        (report.reviewer_evaluations || []).map((reviewer) => mapAgentReviewerToEvaluation(reviewer, report))
      )

      const allEvaluations = [...agentEvaluations, ...legacyEvaluations]
      setEvaluations(allEvaluations)

      const { data: assignmentsData } = await supabase
        .from('assignments')
        .select('assignment_id, assignment_type, status, judges(judge_id, name, title, firm)')
        .eq('deck_id', resolvedParams.id)

      setAssignmentCount(assignmentsData?.length || 0)
      const pendingAi = (assignmentsData as AssignmentWithJudgeLite[] | null)?.filter(
        (a) => a.status === 'pending' && ((a.assignment_type || 'ai') === 'ai')
      ).length || 0
      setPendingAiAssignmentCount(pendingAi)
      setFailedAssignments((assignmentsData as AssignmentWithJudgeLite[] | null)?.filter((a) => a.status === 'failed') || [])
    } catch (error) {
      console.error('Error fetching results:', error)
    } finally {
      setLoading(false)
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!authorized) return
    fetchResults()
  }, [authorized, resolvedParams.id])

  useEffect(() => {
    if (!authorized) return
    if (deck?.status === 'evaluating') {
      const id = setInterval(() => { fetchResults() }, 3000)
      return () => clearInterval(id)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized, deck?.status])

  useEffect(() => {
    if (!authorized || defaultProviderLoadedRef.current) return
    const load = async () => {
      try {
        const response = await authFetch('/api/settings/evaluation')
        if (!response.ok) return
        const data = await response.json()
        if (isKnownLLMProvider(data.defaultLlmProvider)) setSelectedLLMProvider(data.defaultLlmProvider)
      } catch { /* use default */ } finally {
        defaultProviderLoadedRef.current = true
      }
    }
    void load()
  }, [authorized])

  useEffect(() => {
    if (!authorized || !autoGenerateRequested || !deck || loading || generating) return
    if (autoGenerateTriggeredRef.current) return
    if (deck.status === 'assigned' && pendingAiAssignmentCount > 0) {
      autoGenerateTriggeredRef.current = true
      void handleGenerateEvaluations()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerateRequested, authorized, deck, generating, loading, pendingAiAssignmentCount])

  const handleGenerateEvaluations = async () => {
    if (!deck) return
    setGenerating(true)
    try {
      const response = await authFetch('/api/evaluations/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deck_id: deck.deck_id, llm_provider: selectedLLMProvider }),
      })
      if (!response.ok) throw new Error('Failed to generate evaluations')
      await fetchResults()
    } catch (error) {
      console.error('Error generating evaluations:', error)
    } finally {
      setGenerating(false)
    }
  }

  const handleReEvaluate = async () => {
    if (!deck) return
    setReEvaluating(true)
    try {
      const response = await authFetch('/api/evaluations/re-evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: deck.deck_id,
          llm_provider: selectedLLMProvider,
          use_same_judges: true,
          visual_analysis: false,
        }),
      })
      if (!response.ok) {
        const err = await response.json()
        throw new Error(err.error || 'Failed to re-evaluate')
      }
      setTimeout(() => { fetchResults() }, 2000)
    } catch (error) {
      console.error('Error re-evaluating:', error)
    } finally {
      setReEvaluating(false)
    }
  }

  const handleResumeFailedEvaluations = async () => {
    if (!deck || failedAssignments.length === 0) return
    setReEvaluating(true)
    try {
      const response = await authFetch('/api/evaluations/re-evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: deck.deck_id,
          llm_provider: selectedLLMProvider,
          use_same_judges: true,
          visual_analysis: false,
          resume_failed_only: true,
        }),
      })
      if (!response.ok) {
        const err = await response.json()
        throw new Error(err.error || 'Failed to resume')
      }
      setTimeout(() => { fetchResults() }, 2000)
    } catch (error) {
      console.error('Error resuming failed evaluations:', error)
    } finally {
      setReEvaluating(false)
    }
  }

  const exportToCSV = () => {
    if (evaluations.length === 0 || !deck) return
    const headers = [
      'Judge ID', 'Judge Name', 'Title', 'Firm', 'Years in VC',
      'Overall Score', 'Recommend Vote', 'Decision',
      'Feedback Pros', 'Feedback Cons', 'Recommendations',
    ]
    const rows = evaluations.map((e) => [
      e.assignments?.judges?.judge_id || '',
      e.assignments?.judges?.name || '',
      e.assignments?.judges?.title || '',
      e.assignments?.judges?.firm || '',
      e.assignments?.judges?.years_in_vc || '',
      e.overall_score,
      e.recommend_vote || (e.pass_fail ? 'Y' : 'N'),
      e.pass_fail ? 'Pass' : 'Fail',
      e.feedback_pros,
      e.feedback_cons,
      e.feedback_recommendations,
    ])
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `results-${deck.teams.team_name}-${deck.version}-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  const exportToJSON = () => {
    if (evaluations.length === 0 || !deck) return
    const data = {
      deck_info: { team_name: deck.teams.team_name, version: deck.version, exported_at: new Date().toISOString() },
      summary: {
        total_evaluations: evaluations.length,
        average_score: (evaluations.reduce((sum, e) => sum + e.overall_score, 0) / evaluations.length).toFixed(2),
        pass_rate: `${evaluations.filter((e) => e.pass_fail).length}/${evaluations.length}`,
      },
      evaluations: evaluations.map((e) => ({
        judge: { ...e.assignments?.judges },
        overall_score: e.overall_score,
        pass_fail: e.pass_fail,
        recommend_vote: e.recommend_vote,
        criterion_scores: getDisplayScores(e),
        feedback: { pros: e.feedback_pros, cons: e.feedback_cons, recommendations: e.feedback_recommendations },
      })),
    }
    const url = window.URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `results-${deck.teams.team_name}-${deck.version}-${new Date().toISOString().split('T')[0]}.json`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  if (checking) return <PageLoader label="Checking access" />
  if (!authorized) return null
  if (loading) return <PageLoader label="Loading results" />
  if (!deck) {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8">
        <div className="mx-auto max-w-4xl">
          <p className="mb-4 text-sm font-semibold text-[#454745]">Deck not found.</p>
          <Link href="/admin/submissions"><Button variant="outline">Back to submissions</Button></Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-4 text-[#0e0f0c] sm:px-8 lg:px-10">
      <div className="mx-auto w-full max-w-[1760px] space-y-3">

        {/* Header */}
        <header className="rounded-[26px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
          <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
            <div className="min-w-0 flex-1">
              <Link href="/admin/submissions" className="inline-flex items-center gap-1.5 text-sm font-black text-[#454745] transition hover:text-[#0e0f0c]">
                <ArrowLeft className="size-4" />
                Submissions
              </Link>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <h1 className="max-w-[620px] truncate text-2xl font-black tracking-normal md:text-3xl">
                  {deck.teams.team_name}
                </h1>
                <Badge variant="outline" className="rounded-full font-black">
                  {deck.version}
                </Badge>
                <Badge
                  variant="outline"
                  className={`rounded-full font-black ${
                    deck.status === 'completed'
                      ? 'border-[#c8efb1] bg-[#e2f6d5] text-[#163300]'
                      : deck.status === 'failed'
                        ? 'border-[#f4c7c7] bg-[#fde8e8] text-[#8a1f1f]'
                        : 'border-[#f0dda0] bg-[#fff7d6] text-[#5a4700]'
                  }`}
                >
                  {deck.status}
                </Badge>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              {deck.file_url && (
                <Button asChild variant="outline" className="rounded-full font-black">
                  <a href={deck.file_url} target="_blank" rel="noreferrer">
                    <FileText className="size-4" />
                    Deck
                  </a>
                </Button>
              )}
              {evaluations.length > 0 && (
                <>
                  <Button variant="outline" onClick={exportToCSV} className="rounded-full font-black">
                    <Download className="size-4" />
                    CSV
                  </Button>
                  <Button variant="outline" onClick={exportToJSON} className="rounded-full font-black">
                    <Download className="size-4" />
                    JSON
                  </Button>
                </>
              )}
              {evaluations.length > 0 && deck.status !== 'evaluating' && (
                <Button
                  onClick={handleReEvaluate}
                  disabled={reEvaluating}
                  variant="outline"
                  className="rounded-full font-black"
                >
                  <RotateCcw className="size-4" />
                  {reEvaluating ? 'Re-evaluating…' : 'Re-evaluate'}
                </Button>
              )}
            </div>
          </div>

          {/* Metrics row */}
          <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
            <OverviewMetric label="Evaluations" value={String(versionSummary.count)} />
            <OverviewMetric
              label="Average score"
              value={formatScore(versionSummary.avgScore)}
            />
            <OverviewMetric
              label="Pass rate"
              value={versionSummary.passPercent}
              detail={versionSummary.count ? `${versionSummary.passRate} recommended` : undefined}
            />
            <OverviewMetric label="Assignments" value={String(assignmentCount)} />
          </div>
        </header>

        {/* Generate evaluations panel */}
        {deck.status === 'assigned' && pendingAiAssignmentCount > 0 && (
          <Card className="rounded-[26px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black">Generate evaluations</h2>
                  <p className="mt-1 text-sm font-semibold text-[#454745]">
                    {pendingAiAssignmentCount} pending AI assignment{pendingAiAssignmentCount !== 1 ? 's' : ''} ready to run.
                  </p>
                </div>
                <Button
                  onClick={handleGenerateEvaluations}
                  disabled={generating}
                  className="shrink-0 rounded-full px-6 font-black"
                >
                  {generating ? 'Generating…' : `Generate ${pendingAiAssignmentCount} evaluation${pendingAiAssignmentCount !== 1 ? 's' : ''}`}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Evaluating spinner */}
        {deck.status === 'evaluating' && (
          <Card className="rounded-[26px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="grid size-10 animate-spin place-items-center rounded-full border-2 border-[#9fe870] border-t-transparent" />
              <div>
                <div className="text-base font-black">Evaluations in progress</div>
                <div className="text-sm font-semibold text-[#454745]">This usually takes a few minutes. Page refreshes automatically.</div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Failed — no assignments */}
        {deck.status === 'failed' && assignmentCount === 0 && (
          <Card className="rounded-[26px] border-[#f4c7c7] bg-[#fde8e8]">
            <CardContent className="p-5">
              <h3 className="text-base font-black text-[#8a1f1f]">Text extraction failed</h3>
              <p className="mt-1 text-sm font-semibold text-[#8a1f1f]">
                {deck.extracted_text || 'Could not extract text from the PDF. Please upload a text-based PDF.'}
              </p>
              <Link href="/admin/upload">
                <Button className="mt-4 rounded-full font-black" variant="outline">Upload new PDF</Button>
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Failed — partial run */}
        {deck.status === 'failed' && assignmentCount > 0 && (
          <Card className="rounded-[26px] border-[#f0dda0] bg-[#fff7d6]">
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-black text-[#5a4700]">Evaluation run incomplete</h3>
                  <p className="mt-1 text-sm font-semibold text-[#5a4700]">
                    {failedAssignments.length} failed · {evaluations.length} completed
                  </p>
                </div>
                <Button
                  onClick={handleResumeFailedEvaluations}
                  disabled={reEvaluating}
                  className="shrink-0 rounded-full font-black"
                  variant="outline"
                >
                  <RefreshCw className="size-4" />
                  {reEvaluating ? 'Resuming…' : 'Resume failed only'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Evaluation workspace */}
        {evaluations.length > 0 && (
          <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="p-5">
              {/* Header + judge tabs */}
              <div className="flex flex-col gap-4 border-b border-[rgba(14,15,12,0.10)] pb-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <h2 className="text-2xl font-black">Evaluation reports</h2>
                  <p className="mt-1 text-sm font-semibold text-[#454745]">
                    {evaluations.length} {evaluations.length === 1 ? 'report' : 'reports'} · Select a judge to view their assessment.
                  </p>
                </div>
                <div className="flex max-w-full gap-2 overflow-x-auto">
                  {evaluations.map((evaluation, index) => {
                    const selected = (selectedEvaluationId || evaluations[0]?.evaluation_id) === evaluation.evaluation_id
                    const judgeName = evaluation.assignments?.judges?.name || `Review ${index + 1}`
                    return (
                      <button
                        key={evaluation.evaluation_id}
                        type="button"
                        onClick={() => setSelectedEvaluationId(evaluation.evaluation_id)}
                        className={`shrink-0 rounded-full px-4 py-2 text-xs font-black transition ${
                          selected
                            ? 'bg-[#0e0f0c] text-white'
                            : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                        }`}
                      >
                        {judgeName}
                        <span className={selected ? 'ml-2 text-[#9fe870]' : 'ml-2 text-[#0e0f0c]'}>
                          {formatScore(evaluation.overall_score)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Selected evaluation */}
              {selectedEvaluation ? (
                <div className="pt-5">
                  {/* Summary bar */}
                  <EvaluationSummaryBar evaluation={selectedEvaluation} />

                  <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
                    {/* Overall score panel */}
                    <OverallScorePanel evaluation={selectedEvaluation} />

                    <div className="space-y-4">
                      {/* Criteria */}
                      <CriteriaOverview evaluation={selectedEvaluation} />

                      {/* Feedback */}
                      <div className="grid gap-4 xl:grid-cols-3">
                        <ReportText title="Strengths" value={selectedEvaluation.feedback_pros} />
                        <ReportText title="Concerns" value={selectedEvaluation.feedback_cons} />
                        <ReportText title="Recommendations" value={selectedEvaluation.feedback_recommendations} />
                      </div>

                      {/* Comments + rejection reasons */}
                      {(selectedEvaluation.comments || (selectedEvaluation.rejection_reasons && selectedEvaluation.rejection_reasons.length > 0)) && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {selectedEvaluation.comments && (
                            <div className="rounded-[22px] bg-[#fff7d6] p-5">
                              <div className="text-xs font-black uppercase text-[#5a4700]">Comments</div>
                              <p className="mt-2 text-sm font-semibold leading-6 text-[#5a4700]">{selectedEvaluation.comments}</p>
                            </div>
                          )}
                          {selectedEvaluation.rejection_reasons && selectedEvaluation.rejection_reasons.length > 0 && (
                            <div className="rounded-[22px] bg-[#fde8e8] p-5">
                              <div className="text-xs font-black uppercase text-[#8a1f1f]">Rejection reasons</div>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {selectedEvaluation.rejection_reasons.map((reason, i) => (
                                  <span key={i} className="rounded-full bg-[#f4c7c7] px-3 py-1 text-xs font-black text-[#8a1f1f]">
                                    {reason}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Prompt button */}
                      {selectedEvaluation.prompt_used && (
                        <div className="flex justify-end">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setPromptContent(selectedEvaluation.prompt_used || '')
                              setPromptJudge(selectedEvaluation.assignments?.judges?.name || '')
                              setShowPromptModal(true)
                            }}
                            className="rounded-full font-black"
                          >
                            View prompt
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        )}

        {/* No evaluations yet */}
        {evaluations.length === 0 && deck.status !== 'assigned' && deck.status !== 'evaluating' && deck.status !== 'failed' && (
          <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="p-8">
              <h2 className="text-2xl font-black">Evaluation report</h2>
              <p className="mt-2 text-sm font-semibold text-[#454745]">
                No evaluations have been generated yet. Assign judges then generate evaluations.
              </p>
              <Link href={`/admin/decks/${resolvedParams.id}/assign`}>
                <Button className="mt-5 rounded-full font-black">Assign judges</Button>
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Failed assignments */}
        {failedAssignments.length > 0 && (
          <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-[rgba(14,15,12,0.10)]">
                <div>
                  <h2 className="text-xl font-black text-[#8a1f1f]">Failed evaluations</h2>
                  <p className="mt-1 text-sm font-semibold text-[#454745]">
                    {failedAssignments.length} assignment{failedAssignments.length !== 1 ? 's' : ''} did not complete.
                  </p>
                </div>
                <Button
                  onClick={handleResumeFailedEvaluations}
                  disabled={reEvaluating}
                  variant="outline"
                  className="shrink-0 rounded-full font-black"
                >
                  <RefreshCw className="size-4" />
                  {reEvaluating ? 'Resuming…' : 'Resume failed'}
                </Button>
              </div>
              <div className="mt-4 space-y-2">
                {failedAssignments.map((assignment) => (
                  <div
                    key={assignment.assignment_id}
                    className="flex items-center justify-between gap-4 rounded-[18px] bg-[#fde8e8] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-black text-[#8a1f1f]">
                        {assignment.judges?.name || 'Unknown judge'}
                      </div>
                      {(assignment.judges?.title || assignment.judges?.firm) && (
                        <div className="mt-0.5 text-xs font-semibold text-[#8a1f1f]/70">
                          {[assignment.judges?.title, assignment.judges?.firm].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <Badge variant="outline" className="shrink-0 rounded-full border-[#f4c7c7] bg-white font-black text-[#8a1f1f]">
                      Failed
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Assign judges CTA if no assignments at all */}
        {assignmentCount === 0 && deck.status === 'uploaded' && (
          <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="grid gap-4 p-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <h2 className="text-xl font-black">No judges assigned</h2>
                <p className="mt-1 text-sm font-semibold text-[#454745]">
                  Assign judges to this deck to begin the evaluation process.
                </p>
              </div>
              <Link href={`/admin/decks/${resolvedParams.id}/assign`}>
                <Button className="rounded-full font-black">
                  <UsersRound className="size-4" />
                  Assign judges
                </Button>
              </Link>
            </CardContent>
          </Card>
        )}
      </div>

      {showPromptModal && (
        <PromptModal
          judge={promptJudge}
          content={promptContent}
          onClose={() => setShowPromptModal(false)}
        />
      )}
    </div>
  )
}
