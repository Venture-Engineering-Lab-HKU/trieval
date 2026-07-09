'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { PageLoader } from '@/components/layout/page-loader'
import {
  AdminOperationsHero,
  AdminOperationsSection,
  AdminOperationsShell,
  AdminOperationsStats,
} from '@/components/admin/admin-operations'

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

  const fetchShortlist = useCallback(async () => {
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
  }, [quotaInput, trackInput])

  useEffect(() => {
    if (!authorized) return
    void fetchShortlist()
  }, [authorized, fetchShortlist])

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
    <AdminOperationsShell maxWidthClassName="max-w-7xl">
      <AdminOperationsHero
        eyebrow="Admin shortlist"
        title="Stage 2 shortlist"
        description="Recommendation-first ranking using 3Y, 2Y, and 1Y tier rules."
      >
        <AdminOperationsStats
          items={[
            { label: 'Applications', value: data?.totals.applications || 0 },
            { label: 'Tier 1', value: data?.totals.tier1 || 0, tone: 'success' },
            { label: 'Tier 2', value: data?.totals.tier2 || 0 },
            { label: 'Selected', value: selectedCount, tone: 'warning' },
          ]}
        />
      </AdminOperationsHero>

      <AdminOperationsSection
        title="Selection controls"
        description="Recompute the shortlist using a new quota or an optional track filter."
      >
        <div className="flex flex-col gap-3 md:flex-row">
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
        </div>
      </AdminOperationsSection>

      <AdminOperationsSection
        title="Ranked teams"
        description="Shortlist output ordered by selection rules, vote pattern, and average score."
      >
        <div className="overflow-hidden rounded-[20px] border border-[rgba(14,15,12,0.10)]">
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
        </div>
      </AdminOperationsSection>
    </AdminOperationsShell>
  )
}
