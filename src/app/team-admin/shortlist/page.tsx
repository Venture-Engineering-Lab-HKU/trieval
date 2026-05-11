'use client'

import { useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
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

export default function TeamAdminShortlistPage() {
  const [loading, setLoading] = useState(true)
  const [quotaInput, setQuotaInput] = useState('30')
  const [trackInput, setTrackInput] = useState('')
  const [data, setData] = useState<ShortlistResponse | null>(null)

  const fetchShortlist = async () => {
    setLoading(true)
    try {
      const quota = Math.max(1, Number(quotaInput) || 30)
      const params = new URLSearchParams({ quota: String(quota) })
      if (trackInput.trim()) params.set('track', trackInput.trim())
      const res = await authFetch(`/api/shortlist?${params.toString()}`)
      if (!res.ok) throw new Error('Failed to load shortlist')
      const payload = (await res.json()) as ShortlistResponse
      setData(payload)
    } catch (err) {
      console.error(err)
      toast.error('Failed to generate shortlist')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void fetchShortlist() }, [])

  const selectedCount = useMemo(
    () => data?.rows.filter((r) => r.selected).length ?? 0,
    [data]
  )

  const exportCsv = () => {
    if (!data?.rows.length) return
    const headers = ['Rank', 'Selected', 'Team', 'Track', 'Tier', 'Votes', 'Avg Score', 'Evaluations']
    const rows = data.rows.map((row) => [
      row.rank ?? '',
      row.selected ? 'Y' : 'N',
      row.team_name,
      row.track,
      row.tier === 0 ? 'Not Qualified' : `Tier ${row.tier}`,
      `${row.yes_votes}Y/${row.no_votes}N`,
      row.average_score,
      row.evaluations_count,
    ])
    const csv = [headers.join(','), ...rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `shortlist-${new Date().toISOString().split('T')[0]}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (loading && !data) return <PageLoader label="Loading shortlist" />

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1440px] space-y-5">

        {/* Header */}
        <header className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6 md:p-7">
          <p className="text-xs font-black uppercase tracking-widest text-[#454745]">Program Lead</p>
          <h1 className="mt-2 text-4xl font-black leading-none md:text-5xl">Shortlist</h1>
          <p className="mt-2 text-sm font-semibold text-[#454745]">
            Recommendation-first ranking using 3Y/2Y/1Y tier rules.
          </p>
        </header>

        {/* Controls */}
        <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)]">
          <CardHeader>
            <CardTitle className="text-xl font-black">Selection controls</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 md:flex-row">
            <Input
              type="number"
              min="1"
              value={quotaInput}
              onChange={(e) => setQuotaInput(e.target.value)}
              placeholder="Quota"
              className="h-10 w-full rounded-full md:w-36"
            />
            <Input
              value={trackInput}
              onChange={(e) => setTrackInput(e.target.value)}
              placeholder="Track (optional)"
              className="h-10 w-full rounded-full md:w-60"
            />
            <Button onClick={fetchShortlist} disabled={loading} className="h-10 rounded-full px-6 font-black">
              {loading ? 'Computing…' : 'Recompute'}
            </Button>
            <Button variant="outline" onClick={exportCsv} className="h-10 rounded-full px-6 font-black">
              Export CSV
            </Button>
          </CardContent>
        </Card>

        {/* Totals */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ['Applications', data?.totals.applications ?? 0],
            ['Tier 1 (3Y)', data?.totals.tier1 ?? 0],
            ['Tier 2 (2Y)', data?.totals.tier2 ?? 0],
            ['Tier 3 (1Y)', data?.totals.tier3 ?? 0],
            ['Selected', selectedCount],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
              <div className="text-xs font-black uppercase tracking-wide text-[#454745]">{label}</div>
              <div className="mt-1.5 text-2xl font-black">{value}</div>
            </div>
          ))}
        </section>

        {/* Table */}
        <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)]">
          <CardHeader>
            <CardTitle className="text-xl font-black">Ranked teams</CardTitle>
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
                  <TableHead>Avg score</TableHead>
                  <TableHead>Evaluations</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.rows ?? []).map((row) => (
                  <TableRow key={row.deck_id}>
                    <TableCell>{row.rank ?? '-'}</TableCell>
                    <TableCell>
                      {row.selected ? (
                        <Badge className="bg-[#9fe870] text-[#163300] hover:bg-[#9fe870]">Y</Badge>
                      ) : (
                        <Badge variant="secondary">N</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-black">{row.team_name}</TableCell>
                    <TableCell>{row.track}</TableCell>
                    <TableCell>
                      {row.tier === 0 ? (
                        <Badge variant="secondary">Not Qualified</Badge>
                      ) : (
                        <Badge>Tier {row.tier}</Badge>
                      )}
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
      </main>
    </div>
  )
}
