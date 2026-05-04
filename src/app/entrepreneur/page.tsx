'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'

type EntrepreneurDeck = {
  deck_id: string
  version: 'before' | 'after'
  status: string
  requested_evaluation_mode: 'ai' | 'human' | 'hybrid'
  created_at: string
  teams: { team_name: string } | { team_name: string }[]
}

function asTeamName(teams: EntrepreneurDeck['teams']): string {
  if (Array.isArray(teams)) {
    return teams[0]?.team_name || 'Unknown Team'
  }
  return teams?.team_name || 'Unknown Team'
}

export default function EntrepreneurPage() {
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const [decks, setDecks] = useState<EntrepreneurDeck[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!authorized) return

    const load = async () => {
      try {
        const response = await authFetch('/api/entrepreneur/decks')
        if (!response.ok) throw new Error('Failed to load submissions')
        const payload = await response.json()
        setDecks(payload.data || [])
      } catch {
        setDecks([])
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authorized])

  const stats = useMemo(() => {
    return {
      total: decks.length,
      completed: decks.filter((deck) => deck.status === 'completed').length,
      pending: decks.filter((deck) => deck.status !== 'completed').length,
    }
  }, [decks])

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading entrepreneur workspace...</div>
  }

  return (
    <div className="trieval-page">
      <div className="trieval-container space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="trieval-pill">Founder Portal</p>
            <h1 className="trieval-display mt-4 text-5xl sm:text-6xl">Entrepreneur workspace</h1>
            <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
              Submit decks, request evaluations, and track results.
            </p>
          </div>
          <Link href="/entrepreneur/new-request">
            <Button>
              New Evaluation Request
            </Button>
          </Link>
        </div>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="text-sm font-semibold text-[#454745]">Total Submissions</div>
              <div className="mt-2 text-4xl font-black text-[#0e0f0c]">{stats.total}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-sm font-semibold text-[#454745]">Completed</div>
              <div className="mt-2 text-4xl font-black text-[#0e0f0c]">{stats.completed}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-sm font-semibold text-[#454745]">In Progress</div>
              <div className="mt-2 text-4xl font-black text-[#0e0f0c]">{stats.pending}</div>
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Recent Submissions</CardTitle>
            <CardDescription>Latest 5 decks you submitted.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {decks.slice(0, 5).map((deck) => (
              <div key={deck.deck_id} className="flex items-center justify-between rounded-[20px] border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] px-4 py-3">
                <div>
                  <div className="font-medium">{asTeamName(deck.teams)}</div>
                  <div className="text-xs font-semibold text-[#454745]">
                    {deck.version} • requested: {deck.requested_evaluation_mode}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{deck.status}</Badge>
                  <Link href={`/entrepreneur/submissions/${deck.deck_id}`}>
                    <Button variant="outline" size="sm">View</Button>
                  </Link>
                </div>
              </div>
            ))}
            {decks.length === 0 && (
              <div className="text-sm text-gray-600">No submissions yet.</div>
            )}
          </CardContent>
        </Card>

        <div>
          <Link href="/entrepreneur/submissions">
            <Button variant="outline">View All Submissions</Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
