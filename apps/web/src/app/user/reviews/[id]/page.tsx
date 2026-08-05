'use client'

import { use, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  ReviewFieldBlock,
  ReviewMetricCard,
} from '@/components/evaluation/review-workspace'
import {
  SubmissionsEmptyState,
  SubmissionsHero,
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

    const load = async () => {
      try {
        const response = await authFetch(`/api/user/review-assignments/${resolvedParams.id}`)
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}))
          throw new Error(payload.error || 'Failed to load assignment')
        }

        const payload: AssignmentDetailsResponse = await response.json()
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
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authLoading, resolvedParams.id, router, user])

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

  if (authLoading) {
    return (
      <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
        <SubmissionsHero
          eyebrow="Human review"
          title="Manual evaluation"
          description="Checking your access before opening the review workspace."
        />
      </SubmissionsPageShell>
    )
  }

  if (!user) {
    return null
  }

  if (loading) {
    return (
      <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
        <SubmissionsHero
          eyebrow="Human review"
          title="Manual evaluation"
          description="Loading the assignment context, rubric, and any previously submitted review."
        />
      </SubmissionsPageShell>
    )
  }

  if (!assignment || !deck) {
    return (
      <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
        <SubmissionsHero
          eyebrow="Human review"
          title="Manual evaluation"
          description="The requested assignment could not be found."
        />
        <SubmissionsSection title="Assignment unavailable" description="This review may have been removed or you may no longer have access to it.">
          <SubmissionsEmptyState
            title="Assignment not found"
            description="Return to your workspace to open another assigned review."
            action={
              <Button asChild variant="outline" className="rounded-full">
                <Link href={returnHref}>Back to workspace</Link>
              </Button>
            }
          />
        </SubmissionsSection>
      </SubmissionsPageShell>
    )
  }

  return (
    <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
      <SubmissionsHero
        eyebrow="Human review"
        title={existingEvaluation ? 'Update submitted evaluation' : 'Manual evaluation'}
        description={`${getTeamName(deck.teams)} • ${deck.version} • ${assignment.panel_name || 'Human panel'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {deck.file_url ? (
              <Button asChild variant="outline" className="hidden rounded-full xl:inline-flex">
                <a href={deck.file_url} target="_blank" rel="noreferrer">
                  Open {materialTitle(deck.content_type)}
                </a>
              </Button>
            ) : null}
            <Button asChild variant="outline" className="hidden rounded-full md:inline-flex">
              <Link href={returnHref}>Back to workspace</Link>
            </Button>
          </div>
        }
      >
        <SubmissionsStatsGrid items={stats} columnsClassName="grid-cols-2 xl:grid-cols-4" />
      </SubmissionsHero>

      <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#0e0f0c] p-4 text-white xl:hidden">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#9fe870]">Review source</p>
            <h2 className="mt-1 truncate text-lg font-black">{getTeamName(deck.teams)}</h2>
            <p className="mt-1 text-xs font-semibold text-white/60">Open the submitted material in a separate view while scoring.</p>
          </div>
          {deck.file_url ? (
            <Button asChild className="shrink-0 bg-[#9fe870] text-[#163300] hover:bg-[#8fe060]">
              <a href={deck.file_url} target="_blank" rel="noreferrer">Open</a>
            </Button>
          ) : null}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(420px,0.9fr)_minmax(0,1.1fr)]">
        <section className="hidden overflow-hidden rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white xl:block">
          <div className="border-b border-[rgba(14,15,12,0.10)] px-5 py-4">
            <h2 className="text-xl font-black">Submission {materialTitle(deck.content_type)}</h2>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Review the source file alongside the scoring form.
            </p>
          </div>
          {deck.file_url && isImageContentType(deck.content_type) ? (
            <div className="flex h-[760px] items-center justify-center bg-[#0e0f0c] p-4">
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
              className="h-[760px] w-full bg-[#fbfcf8]"
            />
          ) : (
            <div className="grid h-[520px] place-items-center p-8 text-center">
              <p className="text-sm font-semibold text-[#454745]">A submission file is not attached to this assignment.</p>
            </div>
          )}
        </section>

        <SubmissionsSection
          title={existingEvaluation ? 'Update your review' : 'Complete your review'}
          description={
            existingEvaluation
              ? 'Submitted reviews can be updated. Previous audit history can be added later without blocking this workflow.'
              : 'Score each rubric dimension, then add structured feedback so every manual review follows the same format.'
          }
        >
          <form className="space-y-6" onSubmit={handleSubmit}>
            <div className="space-y-4">
              {metrics.map((metric) => {
                const min = metric.min_score ?? ((metric.max_score ?? 7) >= 10 ? 0 : 1)
                const max = metric.max_score ?? 7

                return (
                  <ReviewMetricCard
                    key={metric.id}
                    title={metric.name}
                    description={metric.description}
                    weightLabel={`Weight ${metric.weight}%`}
                    rangeLabel={`${min}-${max}`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-black text-[#454745]">Score</span>
                        <span className="rounded-full bg-[#e2f6d5] px-3 py-1 text-sm font-black text-[#163300]">
                          {scoreDraft[metric.id] ?? min}
                        </span>
                      </div>
                      <input
                      id={`metric-${metric.id}`}
                      type="range"
                      min={min}
                      max={max}
                      step="0.1"
                      value={scoreDraft[metric.id] ?? min}
                      onChange={(event) => {
                        const value = Number(event.target.value)
                        setScoreDraft((prev) => ({ ...prev, [metric.id]: value }))
                      }}
                      className="h-3 w-full cursor-pointer accent-[#163300]"
                      />
                    </div>
                  </ReviewMetricCard>
                )
              })}
            </div>

            <div className="grid gap-4">
              <ReviewFieldBlock
                title="Strengths"
                description="Call out what is strongest so the team understands what is working."
              >
                <Textarea
                  id="feedbackPros"
                  value={feedbackPros}
                  onChange={(event) => setFeedbackPros(event.target.value)}
                  rows={4}
                  className="rounded-[22px] border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] px-5 py-4 text-base"
                />
              </ReviewFieldBlock>

              <ReviewFieldBlock
                title="Weaknesses"
                description="Be explicit about the risks, missing evidence, or problems that block confidence."
              >
                <Textarea
                  id="feedbackCons"
                  value={feedbackCons}
                  onChange={(event) => setFeedbackCons(event.target.value)}
                  rows={4}
                  className="rounded-[22px] border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] px-5 py-4 text-base"
                />
              </ReviewFieldBlock>

              <ReviewFieldBlock
                title="Recommendations"
                description="Give the submitter clear next-step guidance instead of generic comments."
              >
                <Textarea
                  id="feedbackRecommendations"
                  value={feedbackRecommendations}
                  onChange={(event) => setFeedbackRecommendations(event.target.value)}
                  rows={4}
                  className="rounded-[22px] border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] px-5 py-4 text-base"
                />
              </ReviewFieldBlock>
            </div>

            <div className="grid gap-4">
              <ReviewFieldBlock
                title="Pass/fail decision"
                description="Set one final decision for this manual review."
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['pass', 'fail'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setDecision(option)}
                      className={`rounded-[20px] border px-5 py-4 text-left text-base font-black transition ${
                        decision === option
                          ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                          : 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] hover:border-[#9fe870]'
                      }`}
                    >
                      {option === 'pass' ? 'Pass' : 'Fail'}
                    </button>
                  ))}
                </div>
              </ReviewFieldBlock>
            </div>

            <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 -mx-4 -mb-4 grid grid-cols-2 gap-2 border-t border-[rgba(14,15,12,0.10)] bg-white/95 px-4 pb-4 pt-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5 md:static md:mx-0 md:mb-0 md:flex md:flex-wrap md:justify-between md:bg-transparent md:px-0 md:pb-0 md:pt-5">
              <Button type="button" variant="outline" onClick={() => void persistReview(true)} disabled={saving} className="rounded-full font-black">
                Save draft
              </Button>
              <div className="contents md:flex md:flex-wrap md:gap-3">
                <Button type="button" variant="outline" onClick={() => router.push(returnHref)} className="hidden rounded-full font-black md:inline-flex">
                  Back to workspace
                </Button>
                <Button type="submit" disabled={saving} className="rounded-full font-black">
                  {saving ? 'Saving...' : existingEvaluation ? 'Update review' : 'Submit review'}
                </Button>
              </div>
            </div>
          </form>

          {existingEvaluation ? (
            <div className="mt-6 rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
              <h3 className="text-lg font-black">Other evaluator reviews</h3>
              <p className="mt-1 text-sm font-semibold text-[#454745]">
                Visible after you submit your own review.
              </p>
              <div className="mt-4 space-y-3">
                {peerEvaluations.length === 0 ? (
                  <p className="text-sm font-semibold text-[#454745]">No other submitted reviews yet.</p>
                ) : (
                  peerEvaluations.map((review) => (
                    <div key={review.evaluation_id} className="rounded-[18px] bg-white p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="font-black">Score {Number(review.overall_score).toFixed(1)}</div>
                        <Badge variant="outline" className="rounded-full bg-white">
                          {review.pass_fail ? 'Pass' : 'Fail'}
                        </Badge>
                      </div>
                      <p className="mt-3 text-sm font-semibold text-[#454745]">{review.feedback_recommendations || 'No recommendations provided.'}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </SubmissionsSection>
      </div>
    </SubmissionsPageShell>
  )
}
