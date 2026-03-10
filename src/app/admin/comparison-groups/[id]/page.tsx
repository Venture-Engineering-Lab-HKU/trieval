'use client'

import { useCallback, useEffect, useMemo, useState, use } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'

type GroupDetailsPayload = {
  group: {
    group_id: string
    name: string
    status: 'draft' | 'running' | 'completed' | 'failed'
    llm_provider: string
    created_at: string
    started_at?: string | null
    completed_at?: string | null
  }
  judges: Array<{
    judge_id: string
    panel_name: string
    position: number
    name: string
    current_workload: number
  }>
  decks: Array<{
    deck_id: string
    team_name: string
    version: string
    status: string
    file_url?: string | null
    evaluations_count: number
    average_score: number | null
    pass_votes: number
    fail_votes: number
    pass_rate: string
    rank: number | null
    created_at: string
  }>
  totals: {
    total_decks: number
    uploaded: number
    assigned: number
    evaluating: number
    completed: number
    failed: number
    total_evaluations: number
  }
}

export default function ComparisonGroupDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['admin'])

  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [exportingType, setExportingType] = useState<'summary' | 'detailed' | null>(null)
  const [payload, setPayload] = useState<GroupDetailsPayload | null>(null)

  const loadGroup = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setLoading(true)
    }

    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}`)
      if (!response.ok) {
        throw new Error('Failed to load comparison group')
      }
      const data = await response.json()
      setPayload(data as GroupDetailsPayload)
    } catch (error) {
      console.error(error)
      toast.error('Failed to load comparison group')
    } finally {
      setLoading(false)
    }
  }, [resolvedParams.id])

  useEffect(() => {
    if (!authorized) return
    loadGroup(true)
  }, [authorized, loadGroup])

  useEffect(() => {
    if (!authorized) return
    if (!payload) return
    if (payload.group.status !== 'running') return

    const interval = setInterval(() => {
      loadGroup(false)
    }, 3000)

    return () => clearInterval(interval)
  }, [authorized, payload, loadGroup])

  const handleRun = async () => {
    setRunning(true)
    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}/run`, {
        method: 'POST',
      })

      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to start run')
      }

      toast.success('Comparison run started')
      await loadGroup(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start run'
      toast.error(message)
    } finally {
      setRunning(false)
    }
  }

  const handleExport = async (type: 'summary' | 'detailed') => {
    setExportingType(type)
    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}/export?type=${type}`)
      if (!response.ok) {
        throw new Error('Failed to export CSV')
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${payload?.group.name || 'comparison-group'}-${type}.csv`
      anchor.click()
      window.URL.revokeObjectURL(url)
      toast.success(`${type} CSV downloaded`)
    } catch (error) {
      console.error(error)
      toast.error('Export failed')
    } finally {
      setExportingType(null)
    }
  }

  const statusBadgeVariant = useMemo(() => {
    const status = payload?.group.status
    if (status === 'failed') return 'destructive'
    if (status === 'completed') return 'default'
    return 'secondary'
  }, [payload?.group.status])

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading comparison group...</div>
  }

  if (!payload) {
    return <div className="container mx-auto py-8">Comparison group not found.</div>
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto max-w-7xl py-8 space-y-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-3xl font-bold" style={{ color: '#003135' }}>
                {payload.group.name}
              </h1>
              <Badge variant={statusBadgeVariant}>{payload.group.status}</Badge>
            </div>
            <p className="text-sm text-gray-600 mt-1">
              Group ID: {payload.group.group_id} • Model: {payload.group.llm_provider}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/comparison-groups">
              <Button variant="outline">Back to Groups</Button>
            </Link>
            <Button
              variant="outline"
              onClick={() => handleExport('summary')}
              disabled={exportingType !== null}
              className="border-[#024950] text-[#024950]"
            >
              {exportingType === 'summary' ? 'Exporting...' : 'Export Summary CSV'}
            </Button>
            <Button
              variant="outline"
              onClick={() => handleExport('detailed')}
              disabled={exportingType !== null}
              className="border-[#024950] text-[#024950]"
            >
              {exportingType === 'detailed' ? 'Exporting...' : 'Export Detailed CSV'}
            </Button>
            <Button
              onClick={handleRun}
              disabled={running || payload.totals.total_decks === 0 || payload.group.status === 'running'}
              className="text-white"
              style={{ backgroundColor: '#024950' }}
            >
              {running ? 'Starting...' : payload.group.status === 'running' ? 'Running...' : 'Start Run'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          <StatCard label="Decks" value={payload.totals.total_decks} />
          <StatCard label="Uploaded" value={payload.totals.uploaded} />
          <StatCard label="Assigned" value={payload.totals.assigned} />
          <StatCard label="Evaluating" value={payload.totals.evaluating} />
          <StatCard label="Completed" value={payload.totals.completed} />
          <StatCard label="Failed" value={payload.totals.failed} />
          <StatCard label="Evaluations" value={payload.totals.total_evaluations} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Judges</CardTitle>
            <CardDescription>These 3 judges are used across all decks in this group.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {payload.judges.map((judge) => (
                <div key={judge.judge_id} className="border rounded-md p-3 bg-white">
                  <div className="text-xs text-gray-500">{judge.panel_name}</div>
                  <div className="font-medium text-sm">{judge.name}</div>
                  <div className="text-xs text-gray-500">{judge.judge_id}</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ranking and Scores</CardTitle>
            <CardDescription>
              Ranked by average score, then pass votes.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {payload.decks.length === 0 ? (
              <div className="px-6 py-8 text-sm text-gray-600">No decks in this group yet.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow style={{ backgroundColor: '#003135' }}>
                    <TableHead className="text-white">Rank</TableHead>
                    <TableHead className="text-white">Team</TableHead>
                    <TableHead className="text-white">Version</TableHead>
                    <TableHead className="text-white">Status</TableHead>
                    <TableHead className="text-white">Avg Score</TableHead>
                    <TableHead className="text-white">Pass Votes</TableHead>
                    <TableHead className="text-white">Evaluations</TableHead>
                    <TableHead className="text-white">Deck</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payload.decks.map((deck) => (
                    <TableRow key={deck.deck_id}>
                      <TableCell>{deck.rank || '-'}</TableCell>
                      <TableCell className="font-medium">{deck.team_name}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{deck.version}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={deck.status === 'failed' ? 'destructive' : deck.status === 'completed' ? 'default' : 'secondary'}>
                          {deck.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{deck.average_score ?? '-'}</TableCell>
                      <TableCell>{deck.pass_votes}</TableCell>
                      <TableCell>{deck.evaluations_count}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {deck.file_url && (
                            <a href={deck.file_url} target="_blank" rel="noreferrer">
                              <Button size="sm" variant="outline">View PDF</Button>
                            </a>
                          )}
                          <Link href={`/decks/${deck.deck_id}/results`}>
                            <Button size="sm" className="text-white" style={{ backgroundColor: '#0FA4AF' }}>
                              Results
                            </Button>
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="px-4 py-3">
        <p className="text-xs text-gray-500">{label}</p>
        <p className="text-xl font-semibold" style={{ color: '#003135' }}>{value}</p>
      </CardContent>
    </Card>
  )
}
