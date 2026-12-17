'use client'

import { use, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ManualReviewForm } from '@/components/evaluation/manual-review-form'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { PageState } from '@/components/layout/page-state'
import {
  SubmissionsPageShell,
} from '@/components/submissions/submissions-overview'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import type { EvaluationMetric } from '@/lib/types'
import { isImageContentType, materialTitle } from '@/lib/workspace/materials'
import { toast } from 'sonner'
import { MaterialLink } from '@/components/submissions/material-link'
import { useMaterialUrl } from '@/hooks/use-material-url'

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
        branch_name?: string | null
        requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
        teams: { team_name: string } | { team_name: string }[]
      }
    | {
        deck_id: string
        version: 'before' | 'after'
        status: string
        file_url?: string
        content_type?: string | null
        branch_name?: string | null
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
  const [scoreDraft, setScoreDraft] = useState<Record<string, number | null>>({})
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

        const initialScores: Record<string, number | null> = {}
        for (const metric of orderedMetrics) {
          const existingScore = payload.existingEvaluation?.criterion_scores?.[metric.id]
            ?? payload.draft?.criterion_scores?.[metric.id]
          initialScores[metric.id] = typeof existingScore === 'number' ? existingScore : null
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

    if (!draft && metrics.some(metric => typeof scoreDraft[metric.id] !== 'number')) {
      toast.error('Please score every rubric metric')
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

  if (authLoading) return <PageLoader label="Opening manual review" />
  if (!user) return null
  if (loading) return <PageLoadingSkeleton label="Loading assignment and rubric" maxWidthClassName="max-w-[1440px]" statCount={4}><SkeletonPanel rows={6} /></PageLoadingSkeleton>
  if (loadError || !assignment || !deck) return <PageState kind="unavailable" title="Assignment unavailable" description="The assignment could not be opened. It may be unavailable or your access may have changed." action={<><Button variant="outline" onClick={() => setReloadIndex(value => value + 1)}>Retry loading assignment</Button><Button asChild variant="outline"><Link href={returnHref}>Back to workspace</Link></Button></>} />

  return (
    <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
      <div className="@container flex min-h-0 flex-col gap-4 trieval-workspace-inset-height">
        <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="ghost" size="icon-sm"><Link href={returnHref} aria-label="Back to reviews">←</Link></Button>
              <h1 className="text-[1.875rem] font-black leading-8 tracking-[-0.04em]">{getTeamName(deck.teams)}</h1>
            </div>
            <p className="ml-10 mt-1 flex flex-wrap gap-x-3 text-[0.6875rem] font-medium text-muted-foreground">
              <strong className="capitalize text-foreground">{existingEvaluation ? 'Submitted' : assignment.status === 'evaluating' ? 'In progress' : assignment.status.replace('_', ' ')}</strong>
              <span>{deck.branch_name || (deck.version === 'after' ? 'Version 2' : 'Version 1')}</span>
              <span>{assignment.panel_name || 'Human panel'}</span>
              <span className="capitalize">Submission {deck.status.replace('_', ' ')}</span>
              <span>{metrics.length} rubric metrics</span>
            </p>
          </div>
          {deck.file_url ? <Button asChild variant="outline" size="sm"><MaterialLink fileUrl={deck.file_url} target="_blank" rel="noreferrer">Open {materialTitle(deck.content_type)} ↗</MaterialLink></Button> : null}
        </header>

        <div className="grid min-h-0 min-w-0 flex-1 gap-4 @4xl:grid-cols-[minmax(0,1.02fr)_minmax(24rem,0.98fr)]">
        <section className="flex min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card">
          <div className="flex min-h-[4.25rem] items-center justify-between gap-3 border-b border-border px-5 py-3">
            <h2 className="text-sm font-black">{materialTitle(deck.content_type)} <span className="font-semibold text-muted-foreground">· submitted material</span></h2>
            <span className="text-xs font-semibold text-muted-foreground">Preview</span>
          </div>
          {deck.file_url ? (
            <SubmittedMaterialPreview fileUrl={deck.file_url} isImage={isImageContentType(deck.content_type)} teamName={getTeamName(deck.teams)} />
          ) : (
            <div className="grid min-h-[32rem] flex-1 place-items-center bg-muted p-8 text-center">
              <p className="text-sm font-semibold text-muted-foreground">A submission file is not attached to this assignment.</p>
            </div>
          )}
        </section>

        <section className="min-h-0 min-w-0 overflow-y-auto rounded-[var(--radius-panel)] border border-border bg-card px-5 pt-4">
          <div className="mb-2 flex min-h-9 items-center justify-between gap-3 border-b border-border pb-3">
            <h2 className="text-base font-black">{existingEvaluation ? 'Update your review' : 'Your review'}</h2>
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold">{metrics.filter(metric => typeof scoreDraft[metric.id] === 'number').length} of {metrics.length} scored</span>
              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full bg-primary" style={{ width: `${metrics.length ? (metrics.filter(metric => typeof scoreDraft[metric.id] === 'number').length / metrics.length) * 100 : 0}%` }} /></span>
            </div>
          </div>
          <ManualReviewForm metrics={metrics} scores={scoreDraft} onScoreChange={(id, value) => setScoreDraft(prev => ({ ...prev, [id]: value }))}
            feedbackPros={feedbackPros} feedbackCons={feedbackCons} feedbackRecommendations={feedbackRecommendations}
            onProsChange={setFeedbackPros} onConsChange={setFeedbackCons} onRecommendationsChange={setFeedbackRecommendations}
            decision={decision} onDecisionChange={setDecision} saving={saving} existingEvaluation={Boolean(existingEvaluation)}
            onSubmit={handleSubmit} onSaveDraft={() => void persistReview(true)} />

          {existingEvaluation ? (
            <div className="mb-4 mt-5 rounded-[var(--radius-control)] border border-border bg-muted/40 p-4">
              <h3 className="text-sm font-black">Other evaluator reviews</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Visible after you submit your own review.
              </p>
              <div className="mt-4 space-y-3">
                {peerEvaluations.length === 0 ? (
                  <p className="text-sm font-semibold text-muted-foreground">No other submitted reviews yet.</p>
                ) : (
                  peerEvaluations.map((review) => (
                    <div key={review.evaluation_id} className="rounded-[var(--radius-control)] bg-card p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="font-black">{Number(review.overall_score).toFixed(1)}</div>
                        <Badge variant="outline" className="rounded-full bg-card">
                          {review.pass_fail ? 'Pass' : 'Fail'}
                        </Badge>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">{review.feedback_recommendations || 'No recommendations provided.'}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>
      </div>
    </SubmissionsPageShell>
  )
}

/** Private deck files embed through a signed link, signed once per view. */
function SubmittedMaterialPreview({ fileUrl, isImage, teamName }: { fileUrl: string; isImage: boolean; teamName: string }) {
  const src = useMaterialUrl(fileUrl, { refresh: false })
  if (!src) return <div className="min-h-[32rem] flex-1 w-full bg-muted" aria-busy="true" />
  return isImage ? (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-muted p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`${teamName} submission image`}
        className="max-h-full max-w-full object-contain"
      />
    </div>
  ) : (
    <iframe
      src={src}
      title="Submission PDF"
      className="min-h-[32rem] flex-1 w-full bg-muted"
    />
  )
}
