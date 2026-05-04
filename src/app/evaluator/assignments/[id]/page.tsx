'use client'

import { use, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import type { EvaluationMetric } from '@/lib/types'
import { toast } from 'sonner'

type AssignmentPayload = {
  assignment_id: string
  deck_id: string
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
  panel_name?: string | null
  decks: {
    deck_id: string
    version: 'before' | 'after'
    status: string
    file_url?: string
    teams: { team_name: string } | { team_name: string }[]
  } | {
    deck_id: string
    version: 'before' | 'after'
    status: string
    file_url?: string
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
}

function asOne<T>(value: T | T[] | undefined | null): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function getTeamName(teams: { team_name: string } | { team_name: string }[] | undefined): string {
  if (!teams) return 'Unknown Team'
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown Team'
  return teams.team_name || 'Unknown Team'
}

export default function EvaluatorAssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const router = useRouter()
  const { checking, authorized } = useRequireRole(['evaluator'])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [assignment, setAssignment] = useState<AssignmentPayload | null>(null)
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [existingEvaluation, setExistingEvaluation] = useState<ExistingEvaluationPayload | null>(null)
  const [scoreDraft, setScoreDraft] = useState<Record<string, number>>({})
  const [feedbackPros, setFeedbackPros] = useState('')
  const [feedbackCons, setFeedbackCons] = useState('')
  const [feedbackRecommendations, setFeedbackRecommendations] = useState('')
  const [recommendVote, setRecommendVote] = useState<'Y' | 'N'>('Y')
  const [decision, setDecision] = useState<'pass' | 'fail'>('pass')

  const deck = useMemo(() => {
    if (!assignment) return null
    return asOne(assignment.decks)
  }, [assignment])

  useEffect(() => {
    if (!authorized) return

    const load = async () => {
      try {
        const response = await authFetch(`/api/evaluator/assignments/${resolvedParams.id}`)
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}))
          throw new Error(payload.error || 'Failed to load assignment')
        }

        const payload: AssignmentDetailsResponse = await response.json()
        setAssignment(payload.assignment)
        const orderedMetrics = [...(payload.metrics || [])].sort((a, b) => a.order - b.order)
        setMetrics(orderedMetrics)
        setExistingEvaluation(payload.existingEvaluation || null)

        const initialScores: Record<string, number> = {}
        for (const metric of orderedMetrics) {
          const existingScore = payload.existingEvaluation?.criterion_scores?.[metric.id]
          initialScores[metric.id] = typeof existingScore === 'number'
            ? existingScore
            : (metric.min_score ?? ((metric.max_score ?? 7) >= 10 ? 0 : 1))
        }
        setScoreDraft(initialScores)

        if (payload.existingEvaluation) {
          setFeedbackPros(payload.existingEvaluation.feedback_pros || '')
          setFeedbackCons(payload.existingEvaluation.feedback_cons || '')
          setFeedbackRecommendations(payload.existingEvaluation.feedback_recommendations || '')
          setRecommendVote(payload.existingEvaluation.recommend_vote === 'N' ? 'N' : 'Y')
          setDecision(payload.existingEvaluation.pass_fail ? 'pass' : 'fail')
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to load assignment'
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authorized, resolvedParams.id])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!assignment) return
    if (existingEvaluation) {
      toast.error('This assignment already has a submitted evaluation')
      return
    }

    if (!feedbackPros.trim() || !feedbackCons.trim() || !feedbackRecommendations.trim()) {
      toast.error('Please fill in pros, cons, and recommendations')
      return
    }

    setSaving(true)
    try {
      const response = await authFetch(`/api/evaluator/assignments/${assignment.assignment_id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          criterion_scores: scoreDraft,
          feedback_pros: feedbackPros.trim(),
          feedback_cons: feedbackCons.trim(),
          feedback_recommendations: feedbackRecommendations.trim(),
          pass_fail: decision === 'pass',
          recommend_vote: recommendVote,
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to submit evaluation')
      }

      toast.success('Evaluation submitted')
      router.push('/evaluator')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to submit evaluation'
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading assignment...</div>
  }

  if (!assignment || !deck) {
    return (
      <div className="container mx-auto py-8">
        <p className="text-gray-600 mb-4">Assignment not found.</p>
        <Link href="/evaluator">
          <Button variant="outline">Back to Evaluator Home</Button>
        </Link>
      </div>
    )
  }

  return (
    <div className="trieval-page">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="trieval-pill">Evaluator</p>
            <h1 className="trieval-display mt-4 text-5xl sm:text-6xl">Manual evaluation</h1>
            <p className="mt-4 text-sm font-semibold text-[#454745]">
              {getTeamName(deck.teams)} • {deck.version} • {assignment.panel_name || 'Human Panel'}
            </p>
          </div>
          <Link href="/evaluator">
            <Button variant="outline">Back</Button>
          </Link>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Assignment Context</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline">status: {assignment.status}</Badge>
            <Badge variant="outline">deck status: {deck.status}</Badge>
            {deck.file_url && (
              <Button asChild size="sm" variant="outline">
                <a href={deck.file_url} target="_blank" rel="noreferrer">Open Deck PDF</a>
              </Button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{existingEvaluation ? 'Submitted Evaluation' : 'Submit Evaluation'}</CardTitle>
            <CardDescription>
              {existingEvaluation
                ? `This assignment was already submitted. Score: ${existingEvaluation.overall_score}`
                : 'Score each metric and provide structured feedback.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-6" onSubmit={handleSubmit}>
              <div className="space-y-4">
                {metrics.map((metric) => {
                  const min = metric.min_score ?? ((metric.max_score ?? 7) >= 10 ? 0 : 1)
                  const max = metric.max_score ?? 7
                  return (
                    <div key={metric.id} className="space-y-2">
                      <Label htmlFor={`metric-${metric.id}`}>
                        {metric.name} ({min}-{max}) • weight {metric.weight}%
                      </Label>
                      <Input
                        id={`metric-${metric.id}`}
                        type="number"
                        min={min}
                        max={max}
                        step="0.1"
                        value={scoreDraft[metric.id] ?? min}
                        onChange={(event) => {
                          const value = Number(event.target.value)
                          setScoreDraft((prev) => ({ ...prev, [metric.id]: value }))
                        }}
                        disabled={Boolean(existingEvaluation)}
                      />
                      <p className="text-xs text-gray-500">{metric.description}</p>
                    </div>
                  )
                })}
              </div>

              <div className="space-y-2">
                <Label htmlFor="feedbackPros">Strengths (Pros)</Label>
                <Textarea
                  id="feedbackPros"
                  value={feedbackPros}
                  onChange={(event) => setFeedbackPros(event.target.value)}
                  rows={4}
                  disabled={Boolean(existingEvaluation)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="feedbackCons">Weaknesses (Cons)</Label>
                <Textarea
                  id="feedbackCons"
                  value={feedbackCons}
                  onChange={(event) => setFeedbackCons(event.target.value)}
                  rows={4}
                  disabled={Boolean(existingEvaluation)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="feedbackRecommendations">Recommendations</Label>
                <Textarea
                  id="feedbackRecommendations"
                  value={feedbackRecommendations}
                  onChange={(event) => setFeedbackRecommendations(event.target.value)}
                  rows={4}
                  disabled={Boolean(existingEvaluation)}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Recommend Vote</Label>
                  <Select
                    value={recommendVote}
                    onValueChange={(value) => setRecommendVote(value as 'Y' | 'N')}
                    disabled={Boolean(existingEvaluation)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Y">Y (Recommend)</SelectItem>
                      <SelectItem value="N">N (Do not recommend)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Decision</Label>
                  <Select
                    value={decision}
                    onValueChange={(value) => setDecision(value as 'pass' | 'fail')}
                    disabled={Boolean(existingEvaluation)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pass">Pass</SelectItem>
                      <SelectItem value="fail">Fail</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {!existingEvaluation && (
                <Button type="submit" disabled={saving}>
                  {saving ? 'Submitting...' : 'Submit Evaluation'}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
