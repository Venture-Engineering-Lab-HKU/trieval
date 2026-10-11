'use client'

import { use, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ManualReviewForm } from '@/components/evaluation/manual-review-form'
import { ReportPageHeader } from '@/components/submissions/report-page-header'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { PageState } from '@/components/layout/page-state'
import {
  SubmissionsPageShell,
  SubmissionsSection,
  SubmissionsStatsGrid,
} from '@/components/submissions/submissions-overview'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import type { EvaluationMetric } from '@/lib/types'
import { isImageContentType, materialTitle } from '@/lib/workspace/materials'
import { toast } from 'sonner'

type AssignmentPayload = {
  assignment_id: string
  deck_id: string
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
  panel_name?: string | null
  decks:
    | {
        deck_id: string
        version: 'before' | 'after'
        status: string
        file_url?: string
        content_type?: string | null
        requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
        teams: { team_name: string } | { team_name: string }[]
      }
    | {
        deck_id: string
        version: 'before' | 'after'
        status: string
        file_url?: string
        content_type?: string | null
        requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
        teams: { team_name: string } | { team_name: string }[]
      }[]
}

type ExistingEvaluationPayload = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number>
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
}

type AssignmentDetailsResponse = {
  assignment: AssignmentPayload
  metrics: EvaluationMetric[]
  existingEvaluation: ExistingEvaluationPayload | null
  draft: {
    criterion_scores?: Record<string, number>
    feedback_pros?: string | null
    feedback_cons?: string | null
    feedback_recommendations?: string | null
    pass_fail?: boolean | null
    updated_at?: string | null
  } | null
  peerEvaluations: Array<{
    evaluation_id: string
    overall_score: number
    pass_fail: boolean
    feedback_pros?: string | null
    feedback_cons?: string | null
    feedback_recommendations?: string | null
    submitted_at?: string | null
  }>
}

function asOne<T>(value: T | T[] | undefined | null): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function getTeamName(teams: { team_name: string } | { team_name: string }[] | undefined): string {
  if (!teams) return 'Unknown team'
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown team'
  return teams.team_name || 'Unknown team'
}

function formatStatusLabel(status: string) {
  return status.replace('_', ' ')
}

export default function EvaluatorAssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const router = useRouter()
  const searchParams = useSearchParams()
  const { loading: authLoading, user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [assignment, setAssignment] = useState<AssignmentPayload | null>(null)
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [existingEvaluation, setExistingEvaluation] = useState<ExistingEvaluationPayload | null>(null)
  const [scoreDraft, setScoreDraft] = useState<Record<string, number>>({})
  const [feedbackPros, setFeedbackPros] = useState('')
  const [feedbackCons, setFeedbackCons] = useState('')
  const [feedbackRecommendations, setFeedbackRecommendations] = useState('')
  const [decision, setDecision] = useState<'pass' | 'fail'>('pass')
  const [peerEvaluations, setPeerEvaluations] = useState<AssignmentDetailsResponse['peerEvaluations']>([])

  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadIndex, setReloadIndex] = useState(0)

  const deck = useMemo(() => {
    if (!assignment) return null
    return asOne(assignment.decks)
  }, [assignment])

  const returnHref = useMemo(() => {
    const value = searchParams.get('return_to')
    if (value?.startsWith('/') && !value.startsWith('//')) return value
    return '/user'
  }, [searchParams])

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }

    let cancelled = false
    const load = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const response = await authFetch(`/api/user/review-assignments/${resolvedParams.id}`)
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}))
          throw new Error(payload.error || 'Failed to load assignment')
        }

        const payload: AssignmentDetailsResponse = await response.json()
        if (!payload.assignment || !Array.isArray(payload.metrics)) throw new Error('Invalid assignment response')
        if (cancelled) return
        setAssignment(payload.assignment)
        const orderedMetrics = [...(payload.metrics || [])].sort((a, b) => a.order - b.order)
        setMetrics(orderedMetrics)
        setExistingEvaluation(payload.existingEvaluation || null)
        setPeerEvaluations(payload.peerEvaluations || [])

        const initialScores: Record<string, number> = {}
        for (const metric of orderedMetrics) {
          const existingScore = payload.existingEvaluation?.criterion_scores?.[metric.id]
            ?? payload.draft?.criterion_scores?.[metric.id]
          initialScores[metric.id] =
            typeof existingScore === 'number'
              ? existingScore
              : (metric.min_score ?? ((metric.max_score ?? 7) >= 10 ? 0 : 1))
        }
        setScoreDraft(initialScores)

        // A different assignment with no saved feedback must not inherit the
        // previous assignment's local text or decision during route navigation.
        setFeedbackPros('')
        setFeedbackCons('')
        setFeedbackRecommendations('')
        setDecision('pass')

        if (payload.existingEvaluation) {
          setFeedbackPros(payload.existingEvaluation.feedback_pros || '')
          setFeedbackCons(payload.existingEvaluation.feedback_cons || '')
          setFeedbackRecommendations(payload.existingEvaluation.feedback_recommendations || '')
          setDecision(payload.existingEvaluation.pass_fail ? 'pass' : 'fail')
        } else if (payload.draft) {
          setFeedbackPros(payload.draft.feedback_pros || '')
          setFeedbackCons(payload.draft.feedback_cons || '')
          setFeedbackRecommendations(payload.draft.feedback_recommendations || '')
          if (typeof payload.draft.pass_fail === 'boolean') {
            setDecision(payload.draft.pass_fail ? 'pass' : 'fail')
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to load assignment'
        if (!cancelled) { setLoadError(message); toast.error(message) }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [authLoading, resolvedParams.id, router, user, reloadIndex])

  const persistReview = async (draft: boolean) => {
    if (!assignment) return

    if (!draft && (!feedbackPros.trim() || !feedbackCons.trim() || !feedbackRecommendations.trim())) {
      toast.error('Please fill in strengths, weaknesses, and recommendations')
      return
    }

    setSaving(true)
    try {
      const response = await authFetch(`/api/user/review-assignments/${assignment.assignment_id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          criterion_scores: scoreDraft,
          feedback_pros: feedbackPros.trim(),
          feedback_cons: feedbackCons.trim(),
          feedback_recommendations: feedbackRecommendations.trim(),
          pass_fail: decision === 'pass',
          draft,
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to submit evaluation')
      }

      toast.success(draft ? 'Draft saved' : existingEvaluation ? 'Review updated' : 'Evaluation submitted')
      if (draft) return
      router.push(returnHref)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to submit evaluation'
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    await persistReview(false)
  }

  const stats = useMemo(() => {
    if (!assignment || !deck) return []

    return [
      { label: 'Assignment', value: formatStatusLabel(assignment.status) },
      { label: 'Submission status', value: deck.status || 'Unknown' },
      { label: 'Rubric', value: `${metrics.length} metrics` },
      {
        label: existingEvaluation ? 'Submitted score' : 'Decision target',
        value: existingEvaluation ? existingEvaluation.overall_score.toFixed(1) : decision === 'pass' ? 'Pass' : 'Fail',
        tone: 'success' as const,
      },
    ]
  }, [assignment, deck, existingEvaluation, metrics.length, decision])

  if (authLoading) return <PageLoader label="Opening manual review" />
  if (!user) return null
  if (loading) return <PageLoadingSkeleton label="Loading assignment and rubric" maxWidthClassName="max-w-[1440px]" statCount={4}><SkeletonPanel rows={6} /></PageLoadingSkeleton>
  if (loadError || !assignment || !deck) return <PageState kind="unavailable" title="Assignment unavailable" description="The assignment could not be opened. It may be unavailable or your access may have changed." action={<><Button variant="outline" onClick={() => setReloadIndex(value => value + 1)}>Retry loading assignment</Button><Button asChild variant="outline"><Link href={returnHref}>Back to workspace</Link></Button></>} />

  return (
    <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
      <div className="@container min-w-0 space-y-6">
      <ReportPageHeader
        title={existingEvaluation ? 'Update submitted evaluation' : 'Manual evaluation'}
        description={`${getTeamName(deck.teams)} • ${deck.version} • ${assignment.panel_name || 'Human panel'}`}
        backHref={returnHref} backLabel="Back to workspace"
        actions={deck.file_url ? <Button asChild variant="outline"><a href={deck.file_url} target="_blank" rel="noreferrer">Open {materialTitle(deck.content_type)}</a></Button> : undefined}
      ><SubmissionsStatsGrid items={stats} columnsClassName="grid-cols-2 @3xl:grid-cols-4" /></ReportPageHeader>

      <p className="text-sm text-muted-foreground @6xl:hidden">{deck.file_url ? 'Open the submitted material above while scoring. An inline preview is available when there is room beside the form.' : 'A submission file is not attached to this assignment.'}</p>

      <div className="@container grid min-w-0 min-w-0 gap-5 @6xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section className="hidden min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card @6xl:block">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-lg font-semibold">Submission {materialTitle(deck.content_type)}</h2>
            <p className="mt-1 text-sm font-semibold text-muted-foreground">
              Review the source file alongside the scoring form.
            </p>
          </div>
          {deck.file_url && isImageContentType(deck.content_type) ? (
            <div className="flex h-[min(760px,65vh)] items-center justify-center bg-primary p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={deck.file_url}
                alt={`${getTeamName(deck.teams)} submission image`}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : deck.file_url ? (
            <iframe
              src={deck.file_url}
              title="Submission PDF"
              className="h-[min(760px,65vh)] w-full bg-muted"
            />
          ) : (
            <div className="grid min-w-0 h-[520px] place-items-center p-8 text-center">
              <p className="text-sm font-semibold text-muted-foreground">A submission file is not attached to this assignment.</p>
            </div>
          )}
        </section>

        <SubmissionsSection
          title={existingEvaluation ? 'Update your review' : 'Complete your review'}
          description={
            existingEvaluation
              ? 'Update your submitted scores, feedback, and decision.'
              : 'Score each rubric dimension, then add structured feedback so every manual review follows the same format.'
          }
        >
          <ManualReviewForm metrics={metrics} scores={scoreDraft} onScoreChange={(id, value) => setScoreDraft(prev => ({ ...prev, [id]: value }))}
            feedbackPros={feedbackPros} feedbackCons={feedbackCons} feedbackRecommendations={feedbackRecommendations}
            onProsChange={setFeedbackPros} onConsChange={setFeedbackCons} onRecommendationsChange={setFeedbackRecommendations}
            decision={decision} onDecisionChange={setDecision} saving={saving} existingEvaluation={Boolean(existingEvaluation)}
            onSubmit={handleSubmit} onSaveDraft={() => void persistReview(true)} onBack={() => router.push(returnHref)} />

          {existingEvaluation ? (
            <div className="mt-6 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-5">
              <h3 className="text-lg font-semibold">Other evaluator reviews</h3>
              <p className="mt-1 text-sm font-semibold text-muted-foreground">
                Visible after you submit your own review.
              </p>
              <div className="mt-4 space-y-3">
                {peerEvaluations.length === 0 ? (
                  <p className="text-sm font-semibold text-muted-foreground">No other submitted reviews yet.</p>
                ) : (
                  peerEvaluations.map((review) => (
                    <div key={review.evaluation_id} className="rounded-[var(--radius-control)] bg-card p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="font-semibold">Score {Number(review.overall_score).toFixed(1)}</div>
                        <Badge variant="outline" className="rounded-full bg-card">
                          {review.pass_fail ? 'Pass' : 'Fail'}
                        </Badge>
                      </div>
                      <p className="mt-3 text-sm font-semibold text-muted-foreground">{review.feedback_recommendations || 'No recommendations provided.'}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </SubmissionsSection>
      </div>
      </div>
    </SubmissionsPageShell>
  )
}
