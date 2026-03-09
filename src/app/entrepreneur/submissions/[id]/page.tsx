'use client'

import { use, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'

type DeckPayload = {
  deck_id: string
  version: 'before' | 'after'
  status: string
  file_url?: string
  requested_evaluation_mode: 'ai' | 'human' | 'hybrid'
  request_notes?: string | null
  requested_at?: string
  created_at: string
  teams: { team_name: string } | { team_name: string }[]
}

type AssignmentPayload = {
  assignment_id: string
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
  panel_name?: string | null
  judge_id?: string | null
  judges?: { judge_id: string; name: string } | { judge_id: string; name: string }[] | null
}

type EvaluationPayload = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  created_at: string
  llm_model?: string | null
  assignments?: AssignmentPayload | AssignmentPayload[] | null
}

function teamName(teams: DeckPayload['teams']): string {
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown Team'
  return teams?.team_name || 'Unknown Team'
}

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

export default function EntrepreneurSubmissionDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['entrepreneur'])

  const [deck, setDeck] = useState<DeckPayload | null>(null)
  const [assignments, setAssignments] = useState<AssignmentPayload[]>([])
  const [evaluations, setEvaluations] = useState<EvaluationPayload[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!authorized) return

    const load = async () => {
      try {
        const response = await authFetch(`/api/entrepreneur/decks/${resolvedParams.id}/results`)
        if (!response.ok) throw new Error('Failed to load results')
        const payload = await response.json()
        setDeck(payload.deck || null)
        setAssignments(payload.assignments || [])
        setEvaluations(payload.evaluations || [])
      } catch {
        setDeck(null)
        setAssignments([])
        setEvaluations([])
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authorized, resolvedParams.id])

  const summary = useMemo(() => {
    const total = evaluations.length
    if (total === 0) {
      return {
        average: null,
        passRate: null,
      }
    }

    const average = evaluations.reduce((sum, item) => sum + item.overall_score, 0) / total
    const passCount = evaluations.filter((item) => item.pass_fail).length

    return {
      average: average.toFixed(2),
      passRate: `${passCount}/${total}`,
    }
  }, [evaluations])

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading deck results...</div>
  }

  if (!deck) {
    return (
      <div className="container mx-auto py-8">
        <p className="text-gray-600 mb-4">Submission not found.</p>
        <Link href="/entrepreneur/submissions">
          <Button variant="outline">Back to Submissions</Button>
        </Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto max-w-5xl py-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold" style={{ color: '#003135' }}>
              {teamName(deck.teams)}
            </h1>
            <p className="text-sm text-gray-600 mt-1">Submission results and evaluation progress.</p>
          </div>
          <Link href="/entrepreneur/submissions">
            <Button variant="outline">Back</Button>
          </Link>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Submission Details</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Badge variant="outline">version: {deck.version}</Badge>
            <Badge variant="outline">status: {deck.status}</Badge>
            <Badge variant="secondary">requested: {deck.requested_evaluation_mode}</Badge>
            {deck.file_url && (
              <Button asChild size="sm" variant="outline">
                <a href={deck.file_url} target="_blank" rel="noreferrer">View Deck</a>
              </Button>
            )}
          </CardContent>
        </Card>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="text-sm text-gray-500">Assignments</div>
              <div className="text-2xl font-bold">{assignments.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-sm text-gray-500">Average Score</div>
              <div className="text-2xl font-bold">{summary.average ?? '-'}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-sm text-gray-500">Pass Rate</div>
              <div className="text-2xl font-bold">{summary.passRate ?? '-'}</div>
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Assignment Status</CardTitle>
            <CardDescription>Current judge assignment progress.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {assignments.map((assignment) => {
              const judge = asOne(assignment.judges)
              return (
                <div key={assignment.assignment_id} className="border rounded-md px-3 py-2 flex items-center justify-between">
                  <div className="text-sm">
                    {assignment.panel_name || assignment.assignment_id} • {judge?.name || assignment.judge_id || 'Pending Judge'}
                  </div>
                  <Badge variant="outline">{assignment.status}</Badge>
                </div>
              )
            })}
            {assignments.length === 0 && (
              <div className="text-sm text-gray-600">No assignments yet. Admin will assign evaluators/judges.</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Evaluation Results</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {evaluations.map((evaluation) => {
              const assignment = asOne(evaluation.assignments)
              const judge = asOne(assignment?.judges)
              return (
                <div key={evaluation.evaluation_id} className="border rounded-md p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-medium">
                      {judge?.name || assignment?.judge_id || 'Judge'}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">score: {evaluation.overall_score}</Badge>
                      <Badge variant={evaluation.pass_fail ? 'default' : 'secondary'}>
                        {evaluation.pass_fail ? 'PASS' : 'FAIL'}
                      </Badge>
                    </div>
                  </div>
                  {evaluation.feedback_pros && (
                    <p className="text-sm text-gray-700"><strong>Pros:</strong> {evaluation.feedback_pros}</p>
                  )}
                  {evaluation.feedback_cons && (
                    <p className="text-sm text-gray-700"><strong>Cons:</strong> {evaluation.feedback_cons}</p>
                  )}
                  {evaluation.feedback_recommendations && (
                    <p className="text-sm text-gray-700"><strong>Recommendations:</strong> {evaluation.feedback_recommendations}</p>
                  )}
                </div>
              )
            })}

            {evaluations.length === 0 && (
              <div className="text-sm text-gray-600">No evaluations generated yet.</div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
