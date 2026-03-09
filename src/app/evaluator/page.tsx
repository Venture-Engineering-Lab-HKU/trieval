'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'

type EvaluatorAssignment = {
  assignment_id: string
  deck_id: string
  panel_name?: string | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
  assigned_at?: string
  decks: {
    deck_id: string
    version: 'before' | 'after'
    status: string
    file_url?: string
    requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
    teams: { team_name: string } | { team_name: string }[]
  } | {
    deck_id: string
    version: 'before' | 'after'
    status: string
    file_url?: string
    requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
    teams: { team_name: string } | { team_name: string }[]
  }[]
}

function teamName(teams: { team_name: string } | { team_name: string }[] | undefined): string {
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown Team'
  return teams?.team_name || 'Unknown Team'
}

function asDeck(item: EvaluatorAssignment['decks']) {
  return Array.isArray(item) ? item[0] : item
}

export default function EvaluatorPage() {
  const { checking, authorized } = useRequireRole(['evaluator'])
  const [loading, setLoading] = useState(true)
  const [assignments, setAssignments] = useState<EvaluatorAssignment[]>([])

  useEffect(() => {
    if (!authorized) return

    const load = async () => {
      try {
        const response = await authFetch('/api/evaluator/assignments')
        if (!response.ok) throw new Error('Failed to load assignments')
        const payload = await response.json()
        setAssignments(payload.data || [])
      } catch {
        setAssignments([])
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authorized])

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading assignments...</div>
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto max-w-6xl py-8 space-y-6">
        <div>
          <h1 className="text-3xl font-bold" style={{ color: '#003135' }}>
            Evaluator Workspace
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Review and submit manual evaluations for assigned decks.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Assigned Decks</CardTitle>
            <CardDescription>Your human-evaluation queue.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {assignments.map((assignment) => {
              const deck = asDeck(assignment.decks)
              return (
                <div
                  key={assignment.assignment_id}
                  className="border rounded-md px-3 py-2 flex items-center justify-between"
                >
                  <div>
                    <div className="font-medium">{teamName(deck?.teams)}</div>
                    <div className="text-xs text-gray-500">
                      {deck?.version} • {assignment.panel_name || 'Human Panel'} • requested: {deck?.requested_evaluation_mode || 'human'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{assignment.status}</Badge>
                    {deck?.file_url && (
                      <Button asChild size="sm" variant="outline">
                        <a href={deck.file_url} target="_blank" rel="noreferrer">Deck</a>
                      </Button>
                    )}
                    <Link href={`/evaluator/assignments/${assignment.assignment_id}`}>
                      <Button size="sm" className="text-white" style={{ backgroundColor: '#024950' }}>
                        {assignment.status === 'completed' ? 'View' : 'Evaluate'}
                      </Button>
                    </Link>
                  </div>
                </div>
              )
            })}

            {assignments.length === 0 && (
              <div className="text-sm text-gray-600">No assignments yet.</div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
