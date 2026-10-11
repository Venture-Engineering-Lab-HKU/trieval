'use client'

import { csvTable } from '@/lib/exports/csv'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { ShortlistDirectoryScreen } from '@/components/admin/shortlist/shortlist-directory-screen'
import { readShortlistDirectory } from '@/lib/workspace/submissions/directory-read'
import type { DirectoryReadState, ShortlistResponse } from '@/lib/workspace/submissions/directory-contracts'

export default function ShortlistPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const [quotaInput, setQuotaInput] = useState('30')
  const [trackInput, setTrackInput] = useState('')
  const key = JSON.stringify([quotaInput, trackInput])
  const [read, setRead] = useState<{ key: string; state: DirectoryReadState; data: ShortlistResponse | null }>({ key, state: 'loading', data: null })
  const generation = useRef(0)
  const readActive = useRef(false)
  const scope = useRef(key)
  scope.current = key

  const fetchShortlist = useCallback(async () => {
    if (!readActive.current || scope.current !== key) return
    const requestId = ++generation.current
    setRead({ key, state: 'loading', data: null })
    const current = () => readActive.current && requestId === generation.current && scope.current === key
    try {
      const data = await readShortlistDirectory(authFetch, quotaInput, trackInput)
      if (!current()) return
      setRead({ key, state: 'ready', data })
    } catch (error) {
      if (!current()) return
      console.error(error)
      toast.error('Failed to generate shortlist')
      setRead({ key, state: 'unavailable', data: null })
    }
  }, [key, quotaInput, trackInput])

  useEffect(() => {
    if (!authorized) return
    const active = readActive
    const reads = generation
    active.current = true
    void fetchShortlist()
    return () => { active.current = false; reads.current++ }
  }, [authorized, fetchShortlist])

  const readState = read.key === key ? read.state : 'loading'
  const data = readState === 'ready' ? read.data : null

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
    const csv = csvTable(headers, rows)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `shortlist-${new Date().toISOString().split('T')[0]}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (checking) return <PageLoader label="Opening shortlist" />
  if (!authorized) return null

  return <ShortlistDirectoryScreen
    readState={readState} data={data} selectedCount={selectedCount}
    quotaInput={quotaInput} trackInput={trackInput}
    onQuotaChange={setQuotaInput} onTrackChange={setTrackInput}
    onRecompute={() => void fetchShortlist()} onExport={exportCsv}
  />
}
