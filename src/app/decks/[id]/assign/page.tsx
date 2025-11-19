'use client'

import { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { supabase } from '@/lib/supabase'
import { sortJudgesById } from '@/lib/judge-utils'
import type { Deck, Judge } from '@/lib/types'

interface DeckWithTeam extends Deck {
  teams: { team_name: string }
}

export default function AssignPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const [deck, setDeck] = useState<DeckWithTeam | null>(null)
  const [judges, setJudges] = useState<Judge[]>([])
  const [selectedJudges, setSelectedJudges] = useState<string[]>([])
  const [assigning, setAssigning] = useState(false)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    fetchDeckAndJudges()
  }, [resolvedParams.id]) // fetchDeckAndJudges is stable so we don't need to include it

  const fetchDeckAndJudges = async () => {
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

      if (deckError || !deckData) {
        throw new Error('Deck not found')
      }

      setDeck(deckData as DeckWithTeam)

      // Fetch available judges
      const { data: judgesData, error: judgesError } = await supabase
        .from('judges')
        .select('*')
        .order('current_workload', { ascending: true })

      if (judgesError) {
        throw new Error('Failed to fetch judges')
      }

      // Filter out judges who already evaluated this team's other version
      const { data: conflictingAssignments } = await supabase
        .from('assignments')
        .select(`
          judge_id,
          decks!inner (
            team_id,
            version
          )
        `)
        .eq('decks.team_id', deckData.team_id)
        .neq('decks.version', deckData.version)

      const conflictingJudges = conflictingAssignments?.map(a => a.judge_id) || []
      const availableJudges = judgesData.filter(j => !conflictingJudges.includes(j.judge_id))

      setJudges(sortJudgesById(availableJudges))
    } catch (error) {
      console.error('Error fetching data:', error)
      alert('Failed to load deck information')
    } finally {
      setLoading(false)
    }
  }

  const autoAssignJudges = () => {
    // Select 5 judges with lowest workload
    const sortedJudges = [...judges].sort((a, b) => a.current_workload - b.current_workload)
    const selected = sortedJudges.slice(0, 5).map(j => j.judge_id)
    setSelectedJudges(selected)
  }

  const handleJudgeToggle = (judgeId: string) => {
    setSelectedJudges(prev =>
      prev.includes(judgeId)
        ? prev.filter(id => id !== judgeId)
        : prev.length < 5
          ? [...prev, judgeId]
          : prev
    )
  }

  const handleAssign = async () => {
    if (selectedJudges.length !== 5) {
      alert('Please select exactly 5 judges')
      return
    }

    setAssigning(true)

    try {
      // Create assignments
      const assignments = selectedJudges.map(judgeId => ({
        deck_id: resolvedParams.id,
        judge_id: judgeId,
        status: 'pending'
      }))

      const { error: assignError } = await supabase
        .from('assignments')
        .insert(assignments)

      if (assignError) {
        throw new Error('Failed to create assignments')
      }

      // Update judge workloads
      for (const judgeId of selectedJudges) {
        await supabase.rpc('increment_workload', { judge_id: judgeId })
      }

      // Update deck status
      await supabase
        .from('decks')
        .update({ status: 'assigned' })
        .eq('deck_id', resolvedParams.id)

      // Redirect to results (we'll implement evaluation generation there)
      router.push(`/decks/${resolvedParams.id}/results`)

    } catch (error) {
      console.error('Assignment error:', error)
      alert('Failed to assign judges. Please try again.')
    } finally {
      setAssigning(false)
    }
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading...</div>
  }

  if (!deck) {
    return <div className="container mx-auto py-8">Deck not found</div>
  }

  return (
    <div className="container mx-auto py-8 max-w-4xl">
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Assign Judges</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <p><strong>Team:</strong> {deck.teams.team_name}</p>
            <p><strong>Version:</strong> <Badge>{deck.version}</Badge></p>
            <p><strong>Status:</strong> <Badge variant="outline">{deck.status}</Badge></p>
          </div>
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle>Select Judges (5 required)</CardTitle>
            <Button onClick={autoAssignJudges} variant="outline">
              Auto-Assign 5 Judges
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {judges.map(judge => (
              <div
                key={judge.judge_id}
                className={`p-4 border rounded-lg cursor-pointer transition-colors ${
                  selectedJudges.includes(judge.judge_id)
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
                onClick={() => handleJudgeToggle(judge.judge_id)}
              >
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h3 className="font-medium">{judge.name}</h3>
                    <Badge variant="outline" className="text-xs font-mono mt-1">
                      {judge.judge_id}
                    </Badge>
                  </div>
                  <Badge variant="secondary">{judge.current_workload}</Badge>
                </div>
                <div className="text-sm text-gray-600 space-y-1">
                  <p>Strictness: {judge.traits.strictness}/5</p>
                  <p>Risk Tolerance: {judge.traits.risk_tolerance}/5</p>
                  <p>Focus: {judge.traits.industry_focus.join(', ')}</p>
                </div>
              </div>
            ))}
          </div>

          {selectedJudges.length > 0 && (
            <div className="mt-6">
              <p className="text-sm text-gray-600 mb-2">
                Selected: {selectedJudges.length}/5 judges
              </p>
              <div className="flex flex-wrap gap-2">
                {selectedJudges.map(judgeId => {
                  const judge = judges.find(j => j.judge_id === judgeId)
                  return (
                    <Badge key={judgeId} variant="default" className="flex items-center gap-1">
                      <span className="font-mono text-xs">{judgeId}</span>
                      <span>•</span>
                      <span>{judge?.name}</span>
                    </Badge>
                  )
                })}
              </div>
            </div>
          )}

          <div className="mt-6">
            <Button
              onClick={handleAssign}
              disabled={selectedJudges.length !== 5 || assigning}
              className="w-full"
            >
              {assigning ? 'Assigning...' : 'Assign Judges & Generate Evaluations'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
