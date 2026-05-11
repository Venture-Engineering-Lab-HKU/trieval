'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'

type ShortlistRow = {
  team_id: string
  team_name: string
  track: string
  deck_id: string
  deck_version: 'before' | 'after'
  yes_votes: number
  no_votes: number
  total_votes: number
  average_score: number
  evaluations_count: number
  tier: 0 | 1 | 2 | 3
  selected: boolean
  rank: number | null
}

type ShortlistResponse = {
  quota: number
  track?: string | null
  rows: ShortlistRow[]
  totals: {
    applications: number
    tier1: number
    tier2: number
    tier3: number
    selected: number
  }
}

export default function ShortlistPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const [loading, setLoading] = useState(true)
  const [quotaInput, setQuotaInput] = useState('30')
  const [trackInput, setTrackInput] = useState('')
  const [data, setData] = useState<ShortlistResponse | null>(null)

  const fetchShortlist = async () => {
    setLoading(true)
    try {
      const quota = Math.max(1, Number(quotaInput) || 30)
      const params = new URLSearchParams({ quota: String(quota) })
      if (trackInput.trim()) {
        params.set('track', trackInput.trim())
      }

      const response = await authFetch(`/api/shortlist?${params.toString()}`)
      if (!response.ok) throw new Error('Failed to load shortlist')
      const payload = (await response.json()) as ShortlistResponse
      setData(payload)
    } catch (error) {
      console.error(error)
      toast.error('Failed to generate shortlist')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!authorized) return
    fetchShortlist()
  }, [authorized])

  const selectedCount = useMemo(
    () => data?.rows.filter((row) => row.selected).length || 0,
    [data]
  )

  const exportCsv = () => {
    if (!data?.rows?.length) return
    const headers = [
      'Rank',
      'Selected',
      'Team',
      'Track',
      'Deck ID',
      'Deck Version',
      'Tier',
      'Yes Votes',
      'No Votes',
      'Total Votes',
      'Average Score',
      'Evaluations Count',
    ]
    const rows = data.rows.map((row) => [
      row.rank ?? '',
      row.selected ? 'Y' : 'N',
      row.team_name,
      row.track,
      row.deck_id,
      row.deck_version,
      row.tier === 0 ? 'Not Qualified' : `Tier ${row.tier}`,
      row.yes_votes,
      row.no_votes,
      row.total_votes,
      row.average_score,
      row.evaluations_count,
    ])
    const csv = [headers.join(','), ...rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `shortlist-${new Date().toISOString().split('T')[0]}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (checking) {
    return <PageLoader label="Opening shortlist" />
  }

  if (!authorized) {
    return null
  }

  if (loading && !data) {
    return <PageLoader label="Loading shortlist" />
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto py-8 max-w-7xl space-y-6">
        <div>
          <h1 className="text-3xl font-bold" style={{ color: '#0e0f0c' }}>
            Stage 2 Shortlist
          </h1>
          <p className="text-gray-600 mt-1">
            Recommendation-first ranking using 3Y/2Y/1Y tier rules.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Selection Controls</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col md:flex-row gap-3">
            <div className="w-full md:w-40">
              <Input
                type="number"
                min="1"
                value={quotaInput}
                onChange={(event) => setQuotaInput(event.target.value)}
                placeholder="Quota"
              />
            </div>
            <div className="w-full md:w-64">
              <Input
                value={trackInput}
                onChange={(event) => setTrackInput(event.target.value)}
                placeholder="Track (optional)"
              />
            </div>
            <Button onClick={fetchShortlist} className="text-white" style={{ backgroundColor: '#163300' }}>
              Recompute
            </Button>
            <Button onClick={exportCsv} variant="outline">
              Export CSV
            </Button>
          </CardContent>
        </Card>

        <section className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <Card><CardContent className="pt-6"><div className="text-sm text-gray-500">Applications</div><div className="text-2xl font-bold">{data?.totals.applications || 0}</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-sm text-gray-500">Tier 1 (3Y)</div><div className="text-2xl font-bold">{data?.totals.tier1 || 0}</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-sm text-gray-500">Tier 2 (2Y)</div><div className="text-2xl font-bold">{data?.totals.tier2 || 0}</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-sm text-gray-500">Tier 3 (1Y)</div><div className="text-2xl font-bold">{data?.totals.tier3 || 0}</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-sm text-gray-500">Selected</div><div className="text-2xl font-bold">{selectedCount}</div></CardContent></Card>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Ranked Teams</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rank</TableHead>
                  <TableHead>Selected</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead>Track</TableHead>
                  <TableHead>Tier</TableHead>
                  <TableHead>Votes</TableHead>
                  <TableHead>Avg Score</TableHead>
                  <TableHead>Evaluations</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.rows || []).map((row) => (
                  <TableRow key={row.deck_id}>
                    <TableCell>{row.rank ?? '-'}</TableCell>
                    <TableCell>
                      {row.selected ? (
                        <Badge className="bg-emerald-600">Y</Badge>
                      ) : (
                        <Badge variant="secondary">N</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-medium">{row.team_name}</TableCell>
                    <TableCell>{row.track}</TableCell>
                    <TableCell>
                      {row.tier === 0 ? <Badge variant="secondary">Not Qualified</Badge> : <Badge>Tier {row.tier}</Badge>}
                    </TableCell>
                    <TableCell>{row.yes_votes}Y / {row.no_votes}N</TableCell>
                    <TableCell>{row.average_score.toFixed(2)}</TableCell>
                    <TableCell>{row.evaluations_count}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
