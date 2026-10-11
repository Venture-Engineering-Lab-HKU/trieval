'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { AdminSubmissionDirectoryScreen } from '@/components/submissions/admin-submission-directory-screen'
import { formatVersionName } from '@/lib/versions/version-format'
import { toSubmissionRows } from '@/lib/workspace/submissions/directory-model'
import { readAdminSubmissionDirectory } from '@/lib/workspace/submissions/directory-read'
import type { DeckWithTeamAndScore, DirectoryReadState, StatusFilter, ModeFilter } from '@/lib/workspace/submissions/directory-contracts'

const emptyDecks: DeckWithTeamAndScore[] = []

export default function SubmissionsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [exporting, setExporting] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all')
  const [cohortFilter, setCohortFilter] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const [read, setRead] = useState<{ key: string | null; state: DirectoryReadState; decks: DeckWithTeamAndScore[] }>({ key: null, state: 'loading', decks: [] })
  const generation = useRef(0)
  const readActive = useRef(false)
  const scope = useRef(cohortFilter)
  scope.current = cohortFilter

  const fetchSubmissions = useCallback(async () => {
    if (!readActive.current || scope.current !== cohortFilter) return
    const requestId = ++generation.current
    setRead({ key: cohortFilter, state: 'loading', decks: [] })
    const current = () => readActive.current && requestId === generation.current && scope.current === cohortFilter
    try {
      const decks = await readAdminSubmissionDirectory(supabase, cohortFilter)
      if (!current()) return
      setRead({ key: cohortFilter, state: 'ready', decks })
      setCurrentPage(1)
    } catch (error) {
      if (!current()) return
      console.error('Error fetching submissions:', error)
      toast.error('Failed to load submissions')
      setRead({ key: cohortFilter, state: 'unavailable', decks: [] })
    }
  }, [cohortFilter])

  useEffect(() => {
    if (!authorized) return
    const active = readActive
    const reads = generation
    active.current = true
    void fetchSubmissions()
    return () => { active.current = false; reads.current++ }
  }, [authorized, fetchSubmissions])

  const readState = read.key === cohortFilter ? read.state : 'loading'
  const decks = readState === 'ready' ? read.decks : emptyDecks

  const filteredDecks = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return decks.filter((deck) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        deck.teams?.team_name?.toLowerCase().includes(normalizedQuery) ||
        deck.cohorts?.name?.toLowerCase().includes(normalizedQuery) ||
        deck.deck_id.toLowerCase().includes(normalizedQuery) ||
        formatVersionName(deck.branch_name, deck.branch_order).toLowerCase().includes(normalizedQuery)
      const matchesStatus = statusFilter === 'all' || deck.status === statusFilter
      const matchesMode = modeFilter === 'all' || (deck.requested_evaluation_mode || 'ai') === modeFilter
      return matchesQuery && matchesStatus && matchesMode
    })
  }, [decks, modeFilter, query, statusFilter])

  const submissionRows = useMemo(() => toSubmissionRows(decks), [decks])
  const filteredSubmissionRows = useMemo(() => toSubmissionRows(filteredDecks), [filteredDecks])

  const totalPages = Math.max(1, Math.ceil(filteredSubmissionRows.length / pageSize))
  const startIndex = (currentPage - 1) * pageSize
  const endIndex = startIndex + pageSize
  const paginatedSubmissions = filteredSubmissionRows.slice(startIndex, endIndex)
  const firstItem = filteredSubmissionRows.length === 0 ? 0 : startIndex + 1
  const lastItem = filteredSubmissionRows.length === 0 ? 0 : Math.min(endIndex, filteredSubmissionRows.length)

  useEffect(() => { setCurrentPage(1) }, [modeFilter, query, statusFilter])

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  const summary = useMemo(() => {
    const readyReports = submissionRows.filter((row) => row.latest_score !== null).length
    return {
      submissions: submissionRows.length,
      versions: decks.length,
      readyReports,
    }
  }, [decks.length, submissionRows])

  const handleBulkExport = async () => {
    setExporting(true)
    try {
      const response = await authFetch('/api/exports/evaluations')
      if (!response.ok) throw new Error('Failed to export evaluations')
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `bulk-evaluations-${new Date().toISOString().split('T')[0]}.csv`
      anchor.click()
      window.URL.revokeObjectURL(url)
      toast.success('Bulk export downloaded')
    } catch (error) {
      console.error(error)
      toast.error('Bulk export failed')
    } finally {
      setExporting(false)
    }
  }

  if (checking) return <PageLoader label="Opening submissions" />
  if (!authorized) return null

  return <AdminSubmissionDirectoryScreen
    readState={readState} rows={paginatedSubmissions} filteredDecks={filteredDecks}
    filteredCount={filteredSubmissionRows.length} summary={summary}
    query={query} statusFilter={statusFilter} modeFilter={modeFilter} cohortFilter={cohortFilter}
    exporting={exporting} currentPage={currentPage} pageSize={pageSize} totalPages={totalPages}
    firstItem={firstItem} lastItem={lastItem} onQueryChange={setQuery}
    onStatusChange={setStatusFilter} onModeChange={setModeFilter}
    onCohortChange={id => { setCohortFilter(id); setCurrentPage(1) }}
    onPageSizeChange={size => { setPageSize(size); setCurrentPage(1) }}
    onPrevious={() => setCurrentPage(p => Math.max(1, p - 1))}
    onNext={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
    onExport={handleBulkExport} onRetry={() => void fetchSubmissions()}
  />
}
