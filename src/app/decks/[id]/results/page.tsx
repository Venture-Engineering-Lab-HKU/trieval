'use client'

import { useState, useEffect, use, useMemo, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { LLMProviderSelector } from '@/components/llm-provider-selector'
import { EvaluationAnalytics } from '@/components/evaluation-analytics'
import { DynamicScoresDisplay } from '@/components/dynamic-scores-display'
import { ReEvaluateModal } from '@/components/re-evaluate-modal'
import type { LLMProvider, EvaluationMetric, VisualAnalysis } from '@/lib/types'
import { isKnownLLMProvider, LLM_CONFIGS } from '@/lib/llm-providers'
import { useRequireRole } from '@/hooks/use-require-role'
import {
  Users,
  CheckCircle2,
  Activity,
  Target,
  Trophy,
  Clock,
  Sparkles,
  Download,
  Upload,
  X,
  Copy,
  RefreshCw
} from 'lucide-react'

interface EvaluationWithJudge {
  evaluation_id: string
  // Legacy fields
  score_novelty?: number
  score_usefulness?: number
  score_team?: number
  score_market?: number
  score_traction?: number
  score_financials?: number
  score_story_design?: number
  // Dynamic fields
  criterion_scores?: Record<string, number>
  metrics_config?: EvaluationMetric[]
  prompt_used?: string
  llm_model?: string
  // Common fields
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
    model_snapshot?: {
      reviewer?: string
    } | null
    rubric_snapshot?: {
      metrics?: EvaluationMetric[]
      rejection_reasons?: string[]
    } | null
  } | Array<{
    prompt_snapshot?: string | null
    model_snapshot?: {
      reviewer?: string
    } | null
    rubric_snapshot?: {
      metrics?: EvaluationMetric[]
      rejection_reasons?: string[]
    } | null
  }> | null
  reviewer_evaluations?: AgentReviewerEvaluation[] | null
}

// Minimal assignment shape used for failed display
interface AssignmentWithJudgeLite {
  assignment_id: string
  status: 'pending' | 'completed' | 'failed'
  assignment_type?: 'ai' | 'human' | null
  judges?: {
    judge_id: string
    name?: string
    title?: string
    firm?: string
  } | null
}

interface DeckWithTeam {
  deck_id: string
  version: string
  status: string
  file_url?: string
  extracted_text?: string
  teams: { team_name: string }
}

// Helper function to format feedback into bullet points
function formatFeedbackList(feedback: string): string[] {
  if (!feedback) return ['No specific feedback provided.']

  const items = feedback
    .split(/[,;.]/)
    .map(item => item.trim())
    .filter(item => item.length > 0)
    .filter(item => !item.match(/^(and|or|also|additionally)$/i))

  if (items.length <= 1) {
    return [feedback.trim()]
  }

  return items.map(item => {
    const cleaned = item.trim()
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  }).slice(0, 4)
}

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function joinFeedback(value: string[] | null | undefined): string {
  return Array.isArray(value) ? value.filter(Boolean).join('. ') : ''
}

function mapAgentReviewerToEvaluation(
  reviewer: AgentReviewerEvaluation,
  report: AgentReport
): EvaluationWithJudge {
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

export default function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['admin'])
  const router = useRouter()
  const searchParams = useSearchParams()
  const autoGenerateRequested = searchParams.get('auto_generate') === '1'
  const autoGenerateTriggeredRef = useRef(false)
  const defaultProviderLoadedRef = useRef(false)
  const [deck, setDeck] = useState<DeckWithTeam | null>(null)
  const [evaluations, setEvaluations] = useState<EvaluationWithJudge[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [selectedLLMProvider, setSelectedLLMProvider] = useState<LLMProvider>('openai-gpt4')
  const [assignmentCount, setAssignmentCount] = useState(0)
  const [pendingAiAssignmentCount, setPendingAiAssignmentCount] = useState(0)
  const [visualAnalysisEnabled, setVisualAnalysisEnabled] = useState(false)
  const [visualAnalysis, setVisualAnalysis] = useState<VisualAnalysis | null>(null)
  const [selectedVisualSlide, setSelectedVisualSlide] = useState<number | null>(null)
  const [showUploadImproved, setShowUploadImproved] = useState(false)
  const [improvedFile, setImprovedFile] = useState<File | null>(null)
  const [uploadingImproved, setUploadingImproved] = useState(false)
  const [reEvaluating, setReEvaluating] = useState(false)
  const [showReEvaluateModal, setShowReEvaluateModal] = useState(false)
  const [showPromptModal, setShowPromptModal] = useState(false)
  const [promptContent, setPromptContent] = useState('')
  const [promptJudge, setPromptJudge] = useState('')
  const [failedAssignments, setFailedAssignments] = useState<AssignmentWithJudgeLite[]>([])

  const visionProviders = useMemo(
    () => Object.entries(LLM_CONFIGS)
      .filter(([, config]) => config.supportsVision)
      .map(([key]) => key as LLMProvider),
    []
  )

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!authorized) return
    fetchResults()
  }, [authorized, resolvedParams.id]) // fetchResults is stable so we don't need to include it

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!authorized) return
    if (deck?.status === 'evaluating') {
      const intervalId = setInterval(() => {
        fetchResults()
      }, 3000)
      return () => clearInterval(intervalId)
    }
  }, [authorized, deck?.status])

  useEffect(() => {
    if (visualAnalysisEnabled) {
      const currentConfig = LLM_CONFIGS[selectedLLMProvider]
      if (!currentConfig?.supportsVision && visionProviders.length > 0) {
        setSelectedLLMProvider(visionProviders[0])
      }
    }
  }, [visualAnalysisEnabled, selectedLLMProvider, visionProviders])

  useEffect(() => {
    if (!authorized) return
    if (defaultProviderLoadedRef.current) return

    const loadDefaultProvider = async () => {
      try {
        const response = await authFetch('/api/settings/evaluation')
        if (!response.ok) {
          return
        }

        const data = await response.json()
        if (isKnownLLMProvider(data.defaultLlmProvider)) {
          setSelectedLLMProvider(data.defaultLlmProvider)
        }
      } catch (error) {
        console.error('Failed to load default evaluation provider:', error)
      } finally {
        defaultProviderLoadedRef.current = true
      }
    }

    void loadDefaultProvider()
  }, [authorized])

  useEffect(() => {
    if (!authorized) return
    if (!autoGenerateRequested) return
    if (!deck || loading || generating) return
    if (autoGenerateTriggeredRef.current) return

    if (deck.status === 'assigned' && pendingAiAssignmentCount > 0) {
      autoGenerateTriggeredRef.current = true
      void handleGenerateEvaluations()
    }
  }, [
    autoGenerateRequested,
    authorized,
    deck,
    generating,
    loading,
    pendingAiAssignmentCount,
  ])

  const fetchResults = async () => {
    try {
      // Fetch deck details
      const { data: deckData, error: deckError } = await supabase
        .from('decks')
        .select(`
          *,
          teams (
            team_name
          )
        `)
        .eq('deck_id', resolvedParams.id)
        .single()

      if (deckError) throw deckError

      setDeck({
        ...deckData,
        teams: Array.isArray(deckData.teams) ? deckData.teams[0] : deckData.teams
      })
      setVisualAnalysisEnabled(deckData.enable_visual_analysis ?? false)

      // Fetch evaluations
      const { data: evaluationsData, error: evaluationsError } = await supabase
        .from('evaluations')
        .select(`
          *,
          assignments!inner (
            assignment_id,
            judges (
              judge_id,
              name,
              title,
              firm,
              years_in_vc,
              expertise,
              personality
            )
          )
        `)
        .eq('assignments.deck_id', resolvedParams.id)

      if (evaluationsError) {
        console.error('Evaluations error:', evaluationsError)
        throw evaluationsError
      }

      const legacyEvaluations = (evaluationsData || []) as EvaluationWithJudge[]

      const { data: agentReportsData, error: agentReportsError } = await supabase
        .from('evaluation_reports')
        .select(`
          report_id,
          created_at,
          evaluation_jobs (
            prompt_snapshot,
            model_snapshot,
            rubric_snapshot
          ),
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
            judges (
              judge_id,
              name,
              title,
              firm,
              years_in_vc,
              expertise,
              personality
            )
          )
        `)
        .eq('deck_id', resolvedParams.id)
        .order('created_at', { ascending: false })

      if (agentReportsError) {
        console.error('Agent reports error:', agentReportsError)
        throw agentReportsError
      }

      const agentEvaluations = ((agentReportsData || []) as AgentReport[]).flatMap((report) =>
        (report.reviewer_evaluations || []).map((reviewer) => mapAgentReviewerToEvaluation(reviewer, report))
      )

      setEvaluations([...agentEvaluations, ...legacyEvaluations])

      const { data: visualData } = await supabase
        .from('visual_analyses')
        .select('*')
        .eq('deck_id', resolvedParams.id)
        .single()

      setVisualAnalysis(visualData as VisualAnalysis | null)
      setSelectedVisualSlide(null)

      // Get assignment count for generation (including failed ones to show errors)
      const { data: assignmentsData } = await supabase
        .from('assignments')
        .select(`
          assignment_id,
          assignment_type,
          status,
          judges (
            judge_id,
            name,
            title,
            firm
          )
        `)
        .eq('deck_id', resolvedParams.id)

      setAssignmentCount(assignmentsData?.length || 0)
      const pendingAi = (assignmentsData as AssignmentWithJudgeLite[] | null)?.filter(
        (assignment) =>
          assignment.status === 'pending' &&
          ((assignment.assignment_type || 'ai') === 'ai')
      ).length || 0
      setPendingAiAssignmentCount(pendingAi)
      
      // Filter and store failed assignments to display errors
      const failed = (assignmentsData as AssignmentWithJudgeLite[] | null)?.filter(a => a.status === 'failed') || []
      setFailedAssignments(failed)
      
      if (failed.length > 0) {
        console.warn(`${failed.length} evaluation(s) failed`)
      }

    } catch (error: unknown) {
      console.error('Error fetching results:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleGenerateEvaluations = async () => {
    if (!deck) return

    setGenerating(true)
    try {
      const response = await authFetch('/api/evaluations/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: deck.deck_id,
          llm_provider: selectedLLMProvider,
          visual_analysis: visualAnalysisEnabled
        })
      })

      if (!response.ok) throw new Error('Failed to generate evaluations')

      await fetchResults()
    } catch (error) {
      console.error('Error generating evaluations:', error)
      alert('Failed to generate evaluations. Please try again.')
    } finally {
      setGenerating(false)
    }
  }

  const handleReEvaluate = async (llmProvider: LLMProvider, useSameJudges: boolean, includeVisualAnalysis: boolean) => {
    if (!deck) return

    setReEvaluating(true)
    try {
      const response = await authFetch('/api/evaluations/re-evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: deck.deck_id,
          llm_provider: llmProvider,
          use_same_judges: useSameJudges,
          visual_analysis: includeVisualAnalysis
        })
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to re-evaluate')
      }

      // Poll for updated results
      setTimeout(() => {
        fetchResults()
      }, 2000)
    } catch (error: unknown) {
      console.error('Error re-evaluating:', error)
      const message = error instanceof Error ? error.message : 'Failed to re-evaluate. Please try again.'
      alert(message)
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
          visual_analysis: visualAnalysisEnabled,
          resume_failed_only: true,
        })
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to resume failed evaluations')
      }

      setTimeout(() => {
        fetchResults()
      }, 2000)
    } catch (error: unknown) {
      console.error('Error resuming failed evaluations:', error)
      const message = error instanceof Error ? error.message : 'Failed to resume failed evaluations. Please try again.'
      alert(message)
    } finally {
      setReEvaluating(false)
    }
  }

  const exportToCSV = () => {
    if (evaluations.length === 0) return

    const headers = [
      'Judge ID', 'Judge Name', 'Title', 'Firm', 'Years in VC', 'Expertise', 'Personality',
      'Overall Score', 'Novelty', 'Usefulness', 'Team', 'Market', 'Traction',
      'Financials', 'Presentation', 'Recommend Vote', 'Decision', 'Duration (minutes)',
      'Feedback Pros', 'Feedback Cons', 'Recommendations'
    ]

    const rows = evaluations.map((evaluation) => [
      evaluation.assignments?.judges?.judge_id || '',
      evaluation.assignments?.judges?.name || '',
      evaluation.assignments?.judges?.title || '',
      evaluation.assignments?.judges?.firm || '',
      evaluation.assignments?.judges?.years_in_vc || '',
      evaluation.assignments?.judges?.expertise || '',
      evaluation.assignments?.judges?.personality || '',
      evaluation.overall_score,
      evaluation.score_novelty || '',
      evaluation.score_usefulness || '',
      evaluation.score_team || '',
      evaluation.score_market || '',
      evaluation.score_traction || '',
      evaluation.score_financials || '',
      evaluation.score_story_design || '',
      evaluation.recommend_vote || (evaluation.pass_fail ? 'Y' : 'N'),
      evaluation.pass_fail ? 'Pass' : 'Fail',
      evaluation.duration_sec ? (evaluation.duration_sec / 60).toFixed(1) : '',
      evaluation.feedback_pros,
      evaluation.feedback_cons,
      evaluation.feedback_recommendations
    ])

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `detailed-evaluation-results-${deck?.teams.team_name}-${deck?.version}-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  const exportToJSON = () => {
    if (evaluations.length === 0) return

    const exportData = {
      deck_info: {
        team_name: deck?.teams.team_name,
        version: deck?.version,
        exported_at: new Date().toISOString()
      },
      summary: {
        total_evaluations: evaluations.length,
        average_score: (evaluations.reduce((sum, e) => sum + e.overall_score, 0) / evaluations.length).toFixed(2),
        pass_rate: `${evaluations.filter(e => e.pass_fail).length}/${evaluations.length}`,
        average_duration_minutes: evaluations.filter(e => e.duration_sec).length > 0
          ? (evaluations.reduce((sum, e) => sum + (e.duration_sec || 0), 0) / evaluations.filter(e => e.duration_sec).length / 60).toFixed(1)
          : null
      },
      evaluations: evaluations.map(evaluation => ({
        judge: {
          judge_id: evaluation.assignments?.judges?.judge_id,
          name: evaluation.assignments?.judges?.name,
          title: evaluation.assignments?.judges?.title,
          firm: evaluation.assignments?.judges?.firm,
          years_in_vc: evaluation.assignments?.judges?.years_in_vc,
          expertise: evaluation.assignments?.judges?.expertise,
          personality: evaluation.assignments?.judges?.personality
        },
        scores: {
          overall: evaluation.overall_score,
          novelty: evaluation.score_novelty,
          usefulness: evaluation.score_usefulness,
          team: evaluation.score_team,
          market: evaluation.score_market,
          traction: evaluation.score_traction,
          financials: evaluation.score_financials,
          presentation: evaluation.score_story_design
        },
        decision: evaluation.pass_fail ? 'Pass' : 'Fail',
        recommend_vote: evaluation.recommend_vote || (evaluation.pass_fail ? 'Y' : 'N'),
        duration_minutes: evaluation.duration_sec ? (evaluation.duration_sec / 60).toFixed(1) : null,
        feedback: {
          pros: evaluation.feedback_pros,
          cons: evaluation.feedback_cons,
          recommendations: evaluation.feedback_recommendations
        }
      }))
    }

    const jsonContent = JSON.stringify(exportData, null, 2)
    const blob = new Blob([jsonContent], { type: 'application/json' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `evaluation-data-${deck?.teams.team_name}-${deck?.version}-${new Date().toISOString().split('T')[0]}.json`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  const handleUploadImproved = async () => {
    if (!improvedFile || !deck) return

    setUploadingImproved(true)
    try {
      // Create or get team
      const { data: existingTeam } = await supabase
        .from('teams')
        .select('team_id')
        .eq('team_name', deck.teams.team_name)
        .single()

      let teamId: string
      if (existingTeam) {
        teamId = existingTeam.team_id
      } else {
        throw new Error('Team not found')
      }

      // Upload PDF to Supabase storage
      const fileName = `${teamId}-after-${Date.now()}.pdf`
      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(fileName, improvedFile)

      if (uploadError) throw uploadError

      // Get public URL
      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      // Create new deck record
      const { data: newDeck, error: deckError } = await supabase
        .from('decks')
        .insert({
          team_id: teamId,
          version: 'after',
          file_url: urlData.publicUrl,
          status: 'uploaded'
        })
        .select('deck_id')
        .single()

      if (deckError || !newDeck) throw deckError

      // Redirect to new deck's assignment page
      router.push(`/decks/${newDeck.deck_id}/assign`)

    } catch (error) {
      console.error('Upload error:', error)
      alert('Upload failed. Please try again.')
    } finally {
      setUploadingImproved(false)
    }
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading...</div>
  }

  if (!deck) {
    return <div className="container mx-auto py-8">Deck not found</div>
  }


  return (
    <div className="trieval-page text-[#0e0f0c] antialiased">
      {/* Top Banner */}
      <header className="relative">
        <div className="mx-auto max-w-7xl">
          <div className="trieval-panel relative overflow-hidden p-0">

            <div className="relative z-10 p-6 md:p-10 flex flex-col md:flex-row md:items-end md:justify-between gap-6">
              <div>
                <div className="trieval-pill gap-2">
                  <Sparkles className="size-3.5" />
                  Evaluation Results
                </div>
                <h1 className="trieval-display mt-4 text-5xl md:text-7xl">
                  {deck.teams.team_name}
                </h1>
                <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
                  Comprehensive VC evaluation results with detailed insights and recommendations.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-[#e2f6d5] px-4 py-2 text-sm font-bold text-[#163300]">
                  Version: {deck.version}
                </div>
                {deck.file_url && (
                  <Button
                    asChild
                    variant="outline"
                    className="border-[#163300] text-[#163300]"
                  >
                    <a href={deck.file_url} target="_blank" rel="noreferrer">
                      View Deck
                    </a>
                  </Button>
                )}
                {evaluations.length > 0 && (
                  <div className="flex gap-2">
                    <Button
                      onClick={exportToCSV}
                      variant="outline"
                      className="border-[#163300] text-[#163300]"
                    >
                      <Download className="size-4 mr-2" />
                      CSV
                    </Button>
                    <Button
                      onClick={exportToJSON}
                      variant="outline"
                      className="border-[#163300] text-[#163300]"
                    >
                      <Download className="size-4 mr-2" />
                      JSON
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="mx-auto max-w-7xl pb-16">


        {/* LLM Provider Selection & Evaluation Generation */}
        {deck.status === 'assigned' && pendingAiAssignmentCount > 0 && (
          <section className="mt-8">
            <div className="trieval-panel p-6">
              <div className="flex items-center gap-2 mb-4">
                <Activity className="size-5 text-[#163300]" />
                <h2 className="text-xl font-semibold tracking-tight text-slate-900">
                  Generate Evaluations
                </h2>
              </div>
              <p className="text-slate-600 mb-6">
                Select your preferred LLM provider and generate {pendingAiAssignmentCount} pending AI evaluation(s).
              </p>

              <LLMProviderSelector
                selectedProvider={selectedLLMProvider}
                onProviderChange={setSelectedLLMProvider}
                requiresVision={visualAnalysisEnabled}
              />

              <div className="mt-6 flex items-start justify-between gap-4 rounded-[20px] border border-dashed border-[#9fe870] bg-[#e2f6d5]/55 p-4">
                <div>
                  <p className="text-sm font-semibold text-[#0e0f0c]">Visual Analysis (GPT Vision)</p>
                  <p className="text-xs text-slate-600 mt-1">
                    Adds a multimodal critique of slide layout, typography, and storytelling. May increase runtime and API cost.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#0e0f0c]">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-gray-300 text-[#163300] focus:ring-[#163300]"
                    checked={visualAnalysisEnabled}
                    onChange={(e) => setVisualAnalysisEnabled(e.target.checked)}
                  />
                  Include
                </label>
              </div>

              <div className="pt-6 border-t border-slate-200 mt-6">
                <Button
                  onClick={handleGenerateEvaluations}
                  disabled={generating}
                  className="w-full py-3 text-lg"
                >
                  {generating ? 'Generating Evaluations...' : `Generate ${pendingAiAssignmentCount} AI Evaluation(s) with ${selectedLLMProvider.toUpperCase()}`}
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* Status Messages */}
        {deck.status === 'evaluating' && (
          <section className="mt-8">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center shadow-sm">
              <Activity className="size-8 text-[#9fe870] mx-auto mb-4 animate-spin" />
              <p className="text-slate-600 text-lg">
                Evaluations are being generated. This may take a few minutes...
              </p>
            </div>
          </section>
        )}

        {deck.status === 'failed' && assignmentCount === 0 && (
          <section className="mt-8">
            <div className="rounded-2xl border border-red-200 bg-red-50 p-8 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-xl font-semibold text-red-700">Text extraction failed</h3>
                  <p className="text-red-800 mt-2 text-sm whitespace-pre-wrap">
                    {deck.extracted_text || 'We could not extract text from your PDF (likely scanned/image-based). Please upload a text-based PDF.'}
                  </p>
                </div>
                <Button
                  onClick={() => router.push('/upload')}
                  className="text-white font-semibold"
                  style={{ backgroundColor: '#DC2626' }}
                >
                  Upload New PDF
                </Button>
              </div>
            </div>
          </section>
        )}

        {deck.status === 'failed' && assignmentCount > 0 && (
          <section className="mt-8">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 shadow-sm">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-xl font-semibold text-amber-800">Evaluation run incomplete</h3>
                  <p className="text-amber-900 mt-2 text-sm">
                    This deck has completed evaluations plus some failed judge runs.
                    Resuming only the failed assignments will place much less load on the model provider than a full re-evaluation.
                  </p>
                  <p className="text-amber-800 mt-2 text-sm">
                    Failed assignments: <span className="font-semibold">{failedAssignments.length}</span> ·
                    Completed evaluations: <span className="font-semibold">{evaluations.length}</span>
                  </p>
                  <div className="mt-4">
                    <p className="text-sm font-semibold text-amber-900 mb-2">Resume model</p>
                    <LLMProviderSelector
                      selectedProvider={selectedLLMProvider}
                      onProviderChange={setSelectedLLMProvider}
                      requiresVision={visualAnalysisEnabled}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Button
                    onClick={handleResumeFailedEvaluations}
                    disabled={reEvaluating || failedAssignments.length === 0}
                    className="text-white font-semibold"
                    style={{ backgroundColor: '#B45309' }}
                  >
                    <RefreshCw className="size-4 mr-2" />
                    Resume Failed Only
                  </Button>
                  <Button
                    onClick={() => setShowReEvaluateModal(true)}
                    disabled={reEvaluating}
                    variant="outline"
                    className="border-amber-400 text-amber-900"
                  >
                    Full Re-evaluate
                  </Button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Re-evaluate Section - Always show after deck is assigned */}
        {(evaluations.length > 0 || failedAssignments.length > 0 || assignmentCount > 0) && deck?.status !== 'failed' && (
          <section className="mt-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 mb-2">Re-evaluate with different AI model?</h3>
                  <p className="text-slate-600">
                    {failedAssignments.length > 0 
                      ? 'Some evaluations failed. Try re-evaluating with a different LLM or same model.' 
                      : 'Generate new evaluations using a different LLM without re-uploading'}
                  </p>
                  {deck?.status === 'evaluating' && (
                    <p className="text-sm text-slate-500 mt-2">
                      Evaluations are currently in progress. Please wait for them to finish before re-running.
                    </p>
                  )}
                </div>
                <Button
                  onClick={() => setShowReEvaluateModal(true)}
                  disabled={reEvaluating || deck?.status === 'evaluating'}
                  className="text-white font-semibold"
                  style={{ backgroundColor: '#163300' }}
                >
                  <Activity className="size-4 mr-2" />
                  Re-evaluate
                </Button>
              </div>
            </div>
          </section>
        )}

        {visualAnalysis && deck?.file_url && (
          <section className="mt-8">
            <div className="rounded-2xl border border-[#9fe870]/50 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold tracking-wide uppercase text-[#9fe870]">Visual Analysis</p>
                  <h3 className="text-2xl font-semibold text-slate-900 mt-2">Slide Design Review</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Powered by {visualAnalysis.model_used}. Highlights presentation strengths and weaknesses per slide.
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-4xl font-bold text-[#163300]">
                    {visualAnalysis.overall_visual_score ? Number(visualAnalysis.overall_visual_score).toFixed(1) : '—'}
                  </p>
                  <p className="text-sm text-slate-500">Overall visual score</p>
                </div>
              </div>

              <div className="p-6 space-y-6">
                {visualAnalysis.summary && (
                  <div className="bg-slate-50 rounded-xl p-4 text-slate-700">
                    {visualAnalysis.summary}
                  </div>
                )}

                {visualAnalysis.themes && visualAnalysis.themes.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-slate-900">Key Themes</p>
                    <div className="flex flex-wrap gap-2">
                      {visualAnalysis.themes.map((theme, idx) => (
                        <span key={idx} className="text-xs px-3 py-1 rounded-full bg-[#F0FBFB] text-[#163300] border border-[#cdffad]">
                          {theme}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {visualAnalysis.recommendations && visualAnalysis.recommendations.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-slate-900">Recommended next steps</p>
                    <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
                      {visualAnalysis.recommendations.map((rec, idx) => (
                        <li key={idx}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {visualAnalysis.slide_findings?.map((finding, idx) => (
                    <div key={`${finding.slide_number}-${idx}`} className="rounded-xl border border-slate-200 p-4 bg-white shadow-sm">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">Slide {finding.slide_number}</p>
                          {finding.title_guess && (
                            <p className="text-xs text-slate-500">{finding.title_guess}</p>
                          )}
                        </div>
                        {finding.severity && (
                          <span className={`text-xs font-semibold px-2 py-1 rounded-full ${
                            finding.severity === 'high'
                              ? 'bg-red-100 text-red-700'
                              : finding.severity === 'medium'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}>
                            {finding.severity} impact
                          </span>
                        )}
                      </div>
                      <div className="mt-3">
                        <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Issues</p>
                        <ul className="list-disc pl-4 text-sm text-slate-700 space-y-1">
                          {finding.issues?.map((issue, issueIdx) => (
                            <li key={issueIdx}>{issue}</li>
                          ))}
                        </ul>
                      </div>
                      {finding.highlights && finding.highlights.length > 0 && (
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Highlights</p>
                          <ul className="list-disc pl-4 text-sm text-emerald-700 space-y-1">
                            {finding.highlights.map((highlight, highlightIdx) => (
                              <li key={highlightIdx}>{highlight}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="mt-4 flex justify-end">
                        <Button
                          variant="outline"
                          size="sm"
                          className="border-[#163300] text-[#163300]"
                          onClick={() => setSelectedVisualSlide(finding.slide_number)}
                        >
                          View slide
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                {selectedVisualSlide && (
                  <div className="mt-6 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-slate-900">
                        Previewing slide {selectedVisualSlide}
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-slate-600 hover:text-slate-900"
                        onClick={() => setSelectedVisualSlide(null)}
                      >
                        Close preview
                      </Button>
                    </div>
                    <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                      <iframe
                        title={`Slide ${selectedVisualSlide}`}
                        src={`${deck.file_url}#page=${selectedVisualSlide}&zoom=120`}
                        className="w-full h-[480px]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Upload Improved Version */}
        {(evaluations.length > 0 || failedAssignments.length > 0) && !showUploadImproved && (
          <section className="mt-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 mb-2">Ready to improve your pitch deck?</h3>
                  <p className="text-slate-600">Upload an improved version based on the feedback below.</p>
                </div>
                <Button
                  onClick={() => setShowUploadImproved(true)}
                  className="text-white font-medium"
                  style={{ backgroundColor: '#9fe870' }}
                >
                  <Upload className="size-4 mr-2" />
                  Upload Improved Version
                </Button>
              </div>
            </div>
          </section>
        )}

        {showUploadImproved && (
          <section className="mt-8">
            <div className="rounded-2xl border border-[#9fe870] bg-[#9fe870]/5 p-6 shadow-sm">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold" style={{ color: '#0e0f0c' }}>Upload Improved Version</h3>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowUploadImproved(false)}
                  className="border-slate-300 text-slate-600 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </Button>
              </div>

              <p className="text-slate-600 mb-4">
                Based on the feedback below, upload your improved pitch deck. This will create an &ldquo;after&rdquo; version for comparison.
              </p>

              <div className="space-y-4">
                <div>
                  <label htmlFor="improved-file" className="block text-sm font-semibold mb-2" style={{ color: '#0e0f0c' }}>
                    Select Improved PDF
                  </label>
                  <Input
                    id="improved-file"
                    type="file"
                    accept=".pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file && file.type === 'application/pdf') {
                        setImprovedFile(file)
                      } else {
                        alert('Please select a PDF file')
                      }
                    }}
                    className="border-slate-300 focus:border-[#163300] focus:ring-[#163300]"
                  />
                  {improvedFile && (
                    <div className="mt-2 p-3 bg-white rounded-lg border border-slate-200">
                      <p className="text-sm font-medium" style={{ color: '#0e0f0c' }}>
                        Selected: {improvedFile.name} ({(improvedFile.size / 1024 / 1024).toFixed(2)} MB)
                      </p>
                    </div>
                  )}
                </div>

                <Button
                  onClick={handleUploadImproved}
                  disabled={!improvedFile || uploadingImproved}
                  className="w-full text-white font-semibold"
                  style={{
                    backgroundColor: uploadingImproved ? '#6B7280' : '#163300'
                  }}
                >
                  {uploadingImproved ? 'Uploading...' : 'Upload & Get New Evaluation'}
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* Analytics Dashboard */}
        {evaluations.length > 0 && (
          <section className="mt-8">
            <EvaluationAnalytics
              evaluations={evaluations}
              deckInfo={{
                team_name: deck.teams.team_name,
                version: deck.version
              }}
            />
          </section>
        )}

        {/* Individual Evaluations - Beautiful Analytics Style */}
        {evaluations.length > 0 && (
          <section className="mt-8">
            <div className="flex items-center gap-2 mb-6">
              <Trophy className="size-6 text-[#9fe870]" />
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight" style={{ color: '#0e0f0c' }}>
                Individual Evaluations ({evaluations.length})
              </h2>
            </div>

            <div className="space-y-6">
              {evaluations.map((evaluation) => (
                <div key={evaluation.evaluation_id} className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg transition hover:shadow-xl">
                  {/* Glass Animation Background */}
                  <div className="absolute -top-12 -right-12 h-48 w-48 rounded-full bg-[#9fe870]/10 blur-3xl transition-all duration-500 group-hover:scale-150 group-hover:bg-[#9fe870]/15"></div>
                  <div className="absolute -bottom-8 -left-8 h-32 w-32 rounded-full bg-[#e2f6d5]/20 blur-2xl transition-all duration-700 group-hover:scale-125"></div>

                  <div className="relative z-10">
                    {/* Judge Header - Streamlined */}
                    <div className="border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white p-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200 shadow-sm">
                            <Users className="size-6 text-[#9fe870]" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              {evaluation.assignments?.judges?.judge_id && (
                                <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-1 text-xs font-mono text-slate-700 ring-1 ring-inset ring-slate-200">
                                  {evaluation.assignments?.judges?.judge_id}
                                </span>
                              )}
                            </div>
                            <h3 className="text-xl font-bold tracking-tight" style={{ color: '#0e0f0c' }}>
                              {evaluation.assignments?.judges?.name || 'Unknown Judge'}
                            </h3>
                            <div className="flex items-center gap-3 mt-1">
                              {evaluation.assignments?.judges?.title && (
                                <span className="text-sm text-slate-600 font-medium">{evaluation.assignments?.judges?.title}</span>
                              )}
                              {evaluation.assignments?.judges?.firm && (
                                <span className="inline-flex items-center rounded-full bg-[#163300]/10 px-2 py-1 text-xs font-medium text-[#163300] ring-1 ring-inset ring-[#163300]/20">
                                  {evaluation.assignments?.judges?.firm}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ring-2 ring-inset ${
                            evaluation.pass_fail
                              ? 'bg-[#9fe870]/10 text-[#163300] ring-[#9fe870]/30'
                              : 'bg-slate-100 text-slate-700 ring-slate-300'
                          }`}>
                            {evaluation.pass_fail ? '✓ PASS' : '✗ FAIL'}
                          </div>
                          <div className="mt-2 text-sm text-slate-600">
                            Vote: <span className="font-semibold">{evaluation.recommend_vote || (evaluation.pass_fail ? 'Y' : 'N')}</span>
                          </div>
                          <div className="mt-2 text-3xl font-bold tracking-tight" style={{ color: '#0e0f0c' }}>
                            {evaluation.overall_score}
                            <span className="text-xl text-slate-500">
                              /{Math.max(...((evaluation.metrics_config || []).map(m => m.max_score ?? 7)), 7)}
                            </span>
                          </div>
                          {evaluation.prompt_used && (
                            <div className="mt-2">
                              <Button
                                onClick={() => {
                                  setPromptContent(evaluation.prompt_used || '')
                                  setPromptJudge(evaluation.assignments?.judges?.name || '')
                                  setShowPromptModal(true)
                                }}
                                size="sm"
                                className="text-white font-medium"
                                style={{ backgroundColor: '#9fe870' }}
                              >
                                View Prompt
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Content - Single Column Layout */}
                    <div className="p-6 space-y-6">
                      {/* Scoring Breakdown - Dynamic Display */}
                      <DynamicScoresDisplay
                        criterionScores={evaluation.criterion_scores || {}}
                        metricsConfig={evaluation.metrics_config || []}
                        legacyScores={{
                          score_novelty: evaluation.score_novelty,
                          score_usefulness: evaluation.score_usefulness,
                          score_team: evaluation.score_team,
                          score_market: evaluation.score_market,
                          score_traction: evaluation.score_traction,
                          score_financials: evaluation.score_financials,
                          score_story_design: evaluation.score_story_design,
                        }}
                      />

                      {/* Feedback - Single Beautiful Section */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {/* Strengths */}
                        <div className="rounded-xl bg-[#9fe870]/5 p-5 ring-1 ring-[#9fe870]/20">
                          <div className="flex items-center gap-2 mb-3">
                            <CheckCircle2 className="size-5 text-[#9fe870]" />
                            <h5 className="font-semibold" style={{ color: '#163300' }}>Strengths</h5>
                          </div>
                          <div className="space-y-2">
                            {formatFeedbackList(evaluation.feedback_pros).map((item, index) => (
                              <div key={index} className="flex items-start gap-2">
                                <span className="text-[#9fe870] mt-1 font-medium">•</span>
                                <p className="text-sm leading-relaxed" style={{ color: '#0e0f0c' }}>{item}</p>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Areas for Improvement */}
                        <div className="rounded-xl bg-slate-100 p-5 ring-1 ring-slate-200">
                          <div className="flex items-center gap-2 mb-3">
                            <Target className="size-5 text-slate-600" />
                            <h5 className="font-semibold text-slate-700">Areas for Improvement</h5>
                          </div>
                          <div className="space-y-2">
                            {formatFeedbackList(evaluation.feedback_cons).map((item, index) => (
                              <div key={index} className="flex items-start gap-2">
                                <span className="text-slate-500 mt-1 font-medium">•</span>
                                <p className="text-sm text-slate-700 leading-relaxed">{item}</p>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Recommendations */}
                        <div className="rounded-xl bg-[#163300]/5 p-5 ring-1 ring-[#163300]/20">
                          <div className="flex items-center gap-2 mb-3">
                            <Sparkles className="size-5 text-[#163300]" />
                            <h5 className="font-semibold" style={{ color: '#163300' }}>Recommendations</h5>
                          </div>
                          <div className="space-y-2">
                            {formatFeedbackList(evaluation.feedback_recommendations).map((item, index) => (
                              <div key={index} className="flex items-start gap-2">
                                <span className="text-[#163300] mt-1 font-medium">•</span>
                                <p className="text-sm leading-relaxed" style={{ color: '#0e0f0c' }}>{item}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Comments + Rejection Reasons */}
                      {(evaluation.comments || (evaluation.rejection_reasons && evaluation.rejection_reasons.length > 0)) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {evaluation.comments && (
                            <div className="rounded-xl bg-amber-50 p-5 ring-1 ring-amber-200">
                              <h5 className="font-semibold text-amber-900 mb-2">Comments</h5>
                              <p className="text-sm text-amber-800 leading-relaxed">{evaluation.comments}</p>
                            </div>
                          )}
                          {evaluation.rejection_reasons && evaluation.rejection_reasons.length > 0 && (
                            <div className="rounded-xl bg-red-50 p-5 ring-1 ring-red-200">
                              <h5 className="font-semibold text-red-900 mb-2">Rejection Reasons</h5>
                              <div className="flex flex-wrap gap-2">
                                {evaluation.rejection_reasons.map((reason, i) => (
                                  <span key={i} className="rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-800 ring-1 ring-red-200">
                                    {reason}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Judge Meta Info */}
                      <div className="flex items-center justify-between pt-4 border-t border-slate-200 flex-wrap gap-2">
                        <div className="flex items-center gap-4 text-sm text-slate-600 flex-wrap">
                          <div className="flex items-center gap-2">
                            <Clock className="size-4" />
                            <span>{evaluation.duration_sec ? `${Math.round(evaluation.duration_sec / 60)} min` : 'N/A'}</span>
                          </div>
                          {evaluation.assignments?.judges?.years_in_vc && (
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                              {evaluation.assignments?.judges?.years_in_vc} years experience
                            </span>
                          )}
                          {evaluation.llm_model && (
                            <span className="inline-flex items-center rounded-full bg-[#163300]/10 px-2 py-1 text-xs font-medium text-[#163300] ring-1 ring-inset ring-[#163300]/20">
                              🤖 {evaluation.llm_model.toUpperCase()}
                            </span>
                          )}
                        </div>
                        {evaluation.assignments?.judges?.personality && (
                          <span className="text-sm text-slate-600">Style: <span className="font-medium">{evaluation.assignments?.judges?.personality}</span></span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Failed Evaluations Section */}
        {failedAssignments.length > 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between gap-4 mb-6 flex-wrap">
              <div className="flex items-center gap-2">
                <X className="size-6 text-red-600" />
                <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-red-700">
                  Failed Evaluations ({failedAssignments.length})
                </h2>
              </div>
              <Button
                onClick={handleResumeFailedEvaluations}
                disabled={reEvaluating}
                className="text-white font-semibold"
                style={{ backgroundColor: '#DC2626' }}
              >
                <RefreshCw className="size-4 mr-2" />
                Resume Failed Only
              </Button>
            </div>

            <div className="space-y-4">
              {failedAssignments.map((assignment: AssignmentWithJudgeLite) => (
                <div key={assignment.assignment_id} className="rounded-2xl border border-red-200 bg-red-50 p-6 shadow-sm">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-4">
                      <div className="rounded-xl bg-red-100 p-3 ring-1 ring-red-200">
                        <Users className="size-6 text-red-600" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          {assignment.judges?.judge_id && (
                            <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-1 text-xs font-mono text-red-700 ring-1 ring-inset ring-red-600/20">
                              {assignment.judges?.judge_id}
                            </span>
                          )}
                        </div>
                        <h3 className="text-xl font-bold tracking-tight text-red-900">
                          {assignment.judges?.name || 'Unknown Judge'}
                        </h3>
                        <div className="flex items-center gap-3 mt-1">
                          {assignment.judges?.title && (
                            <span className="text-sm text-red-700 font-medium">{assignment.judges?.title}</span>
                          )}
                          {assignment.judges?.firm && (
                            <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20">
                              {assignment.judges?.firm}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ring-2 ring-inset bg-red-100 text-red-700 ring-red-300">
                      ✗ FAILED
                    </div>
                  </div>
                  <div className="mt-4 rounded-lg bg-red-100 p-4 ring-1 ring-red-200">
                    <p className="text-sm font-semibold text-red-900 mb-1">Error Details:</p>
                    <p className="text-sm text-red-800">
                      Evaluation generation failed. This may be due to LLM API errors, schema validation failures, or quota limits. Check the server logs for detailed error messages.
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {showPromptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setShowPromptModal(false)}
          />

          <div className="relative w-full max-w-3xl mx-4 bg-white rounded-2xl shadow-2xl overflow-y-auto max-h-[90vh]">
            <div className="bg-gradient-to-r from-[#0e0f0c] to-[#163300] px-6 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">Prompt Used</h3>
                {promptJudge && (
                  <p className="text-white/80 text-sm">Judge: {promptJudge}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => navigator.clipboard.writeText(promptContent)}
                  variant="outline"
                  className="border-white/30 text-white hover:bg-white/10"
                >
                  <Copy className="size-4 mr-2" />
                  Copy
                </Button>
                <button
                  onClick={() => setShowPromptModal(false)}
                  className="text-white/80 hover:text-white"
                >
                  <X className="size-5" />
                </button>
              </div>
            </div>

            <div className="p-6">
              <pre className="text-xs whitespace-pre-wrap break-words text-slate-900 bg-slate-50 p-4 rounded-lg border border-slate-200">{promptContent}</pre>
            </div>
          </div>
        </div>
      )}

      {/* Re-evaluate Modal */}
      <ReEvaluateModal
        isOpen={showReEvaluateModal}
        onClose={() => setShowReEvaluateModal(false)}
        onConfirm={handleReEvaluate}
        currentLLMProvider={selectedLLMProvider}
        visualAnalysisEnabled={visualAnalysisEnabled}
      />
    </div>
  )
}
