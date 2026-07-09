'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { CohortSelector } from '@/components/teams/cohort-selector'
import {
  EntrepreneurSubmissionCard,
  SubmissionsEmptyState,
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsSection,
  SubmissionsStatsGrid,
} from '@/components/submissions/submissions-overview'
import { formatVersionName, formatVersionStatus } from '@/lib/versions/version-format'
import { fetchAdminDeckEvaluationSummaries } from '@/lib/evaluation/admin-evaluation-results'

type ReviewMode = 'ai' | 'human' | 'hybrid'
type MaterialType = 'pdf' | 'image' | 'video'
type SourceType = 'upload' | 'external_url'

interface DeckWithTeamAndScore {
  deck_id: string
  team_id?: string | null
  cohort_id?: string | null
  version: string
  branch_name?: string | null
  branch_created_from_deck_id?: string | null
  branch_order?: number | null
  status: string
  requested_evaluation_mode?: ReviewMode | null
  content_type?: MaterialType | null
  source_type?: SourceType | null
  created_at: string
  file_url?: string | null
  teams?: { team_name?: string | null } | null
  cohorts?: { name?: string | null } | null
  average_score?: number
  pass_rate?: string
  scale_max?: number
}

type AdminSubmissionRow = {
  submission_id: string
  title: string
  track: string
  latest_status: string
  latest_score: number | null
  updated_at: string
  latest_deck_id: string
  branches: Array<{
    branch_id: string
    branch_name: string
    branch_order: number
    status: string
    latest_score: number | null
    created_at: string
  }>
}

type StatusFilter = 'all' | 'uploaded' | 'assigned' | 'evaluating' | 'completed' | 'failed'
type ModeFilter = 'all' | ReviewMode

function scoreLabel(deck: DeckWithTeamAndScore) {
  if (typeof deck.average_score !== 'number') return '—'
  return `${deck.average_score}/${deck.scale_max || 7}`
}

function branchSortValue(deck: Pick<DeckWithTeamAndScore, 'branch_order' | 'created_at'>) {
  return `${String(deck.branch_order || 1).padStart(5, '0')}:${deck.created_at}`
}

function submissionKey(deck: DeckWithTeamAndScore) {
  return deck.team_id || deck.branch_created_from_deck_id || deck.deck_id
}

function toSubmissionRows(decks: DeckWithTeamAndScore[]): AdminSubmissionRow[] {
  const groups = new Map<string, DeckWithTeamAndScore[]>()

  for (const deck of decks) {
    const key = submissionKey(deck)
    groups.set(key, [...(groups.get(key) || []), deck])
  }

  return Array.from(groups.entries()).map(([key, group]) => {
    const branches = [...group].sort((left, right) => branchSortValue(left).localeCompare(branchSortValue(right)))
    const latest = branches[branches.length - 1]

    return {
      submission_id: key,
      title: latest.teams?.team_name?.trim() || latest.branch_name?.trim() || 'Untitled submission',
      track: latest.cohorts?.name?.trim() || 'Independent',
      latest_status: latest.status,
      latest_score: typeof latest.average_score === 'number' ? latest.average_score : null,
      updated_at: latest.created_at,
      latest_deck_id: latest.deck_id,
      branches: branches.map((branch) => ({
        branch_id: branch.deck_id,
        branch_name: formatVersionName(branch.branch_name, branch.branch_order),
        branch_order: branch.branch_order || 1,
        status: branch.status,
        latest_score: typeof branch.average_score === 'number' ? branch.average_score : null,
        created_at: branch.created_at,
      })),
    }
  }).sort((left, right) => new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime())
}

export default function SubmissionsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [decks, setDecks] = useState<DeckWithTeamAndScore[]>([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all')
  const [cohortFilter, setCohortFilter] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const fetchSubmissions = useCallback(async () => {
    setLoading(true)
    try {
      let decksQuery = supabase
        .from('decks')
        .select(`
          deck_id,
          team_id,
          cohort_id,
          version,
          branch_name,
          branch_created_from_deck_id,
          branch_order,
          status,
          requested_evaluation_mode,
          content_type,
          source_type,
          file_url,
          created_at,
          teams (
            team_name
          ),
          cohorts (
            name
          )
        `)
        .order('created_at', { ascending: false })

      if (cohortFilter) {
        decksQuery = decksQuery.eq('cohort_id', cohortFilter)
      }

      const { data: decksData, error: decksError } = await decksQuery

      if (decksError) throw new Error('Failed to fetch submissions')

      const scoreSummaries = await fetchAdminDeckEvaluationSummaries(
        supabase,
        (decksData || []).map((deck) => deck.deck_id)
      )

      const decksWithScores = (decksData || []).map((deck) => {
        const summary = scoreSummaries.get(deck.deck_id)
        return {
          ...deck,
          teams: Array.isArray(deck.teams) ? deck.teams[0] : deck.teams,
          cohorts: Array.isArray(deck.cohorts) ? deck.cohorts[0] : deck.cohorts,
          file_url: deck.file_url,
          average_score: summary?.average_score,
          pass_rate: summary?.pass_rate,
          scale_max: summary?.scale_max,
        } as DeckWithTeamAndScore
      })

      setDecks(decksWithScores)
      setCurrentPage(1)
    } catch (error) {
      console.error('Error fetching submissions:', error)
      toast.error('Failed to load submissions')
    } finally {
      setLoading(false)
    }
  }, [cohortFilter])

  useEffect(() => {
    if (!authorized) return
    void fetchSubmissions()
  }, [authorized, fetchSubmissions])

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
  if (loading) return <PageLoader label="Loading submissions" />

  return (
    <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
      <SubmissionsHero
        title="Submissions"
        description="Manage pitch materials, versions, scores, and reports from one place."
        actions={
          <Link href="/admin/new-submission">
            <Button>
              <Plus className="size-4" />
              New submission
            </Button>
          </Link>
        }
      >
        <SubmissionsStatsGrid
          items={[
            { label: 'Submissions', value: summary.submissions },
            { label: 'Versions', value: summary.versions },
            { label: 'Reports ready', value: summary.readyReports, tone: 'success' },
          ]}
        />
      </SubmissionsHero>

      <SubmissionsSection
        title="Submission list"
        description={`${filteredSubmissionRows.length} ${filteredSubmissionRows.length === 1 ? 'result' : 'results'}${statusFilter !== 'all' || modeFilter !== 'all' || cohortFilter || query ? ' (filtered)' : ''}`}
        actions={
          <div className="grid gap-2 md:grid-cols-[minmax(220px,1fr)_160px_160px_170px_auto]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search submission or team…"
                className="h-10 rounded-full pl-10 font-semibold"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-10 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
            >
              <option value="all">All status</option>
              <option value="uploaded">Ready</option>
              <option value="assigned">Queued</option>
              <option value="evaluating">Evaluating</option>
              <option value="completed">Report ready</option>
              <option value="failed">Needs attention</option>
            </select>
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as ModeFilter)}
              className="h-10 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
            >
              <option value="all">All review types</option>
              <option value="ai">AI</option>
              <option value="human">Human</option>
              <option value="hybrid">AI + Human</option>
            </select>
            <CohortSelector
              value={cohortFilter}
              onChange={(id) => { setCohortFilter(id); setCurrentPage(1) }}
              placeholder="All teams"
              includeAll
              className="w-full"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleBulkExport}
              disabled={exporting}
              className="h-10 rounded-full px-5 font-black"
            >
              {exporting ? 'Exporting...' : 'Export CSV'}
            </Button>
          </div>
        }
      >
            <div className="mt-2 space-y-2">
              {paginatedSubmissions.length === 0 ? (
                <SubmissionsEmptyState
                  title="No submissions found"
                  description="Upload a PDF or clear filters to see existing submissions."
                  action={(
                    <Link href="/admin/new-submission">
                      <Button className="rounded-full px-6 font-black">New submission</Button>
                    </Link>
                  )}
                />
              ) : (
                paginatedSubmissions.map((row) => {
                  const latestBranch = row.branches[row.branches.length - 1]
                  const latestDeck = filteredDecks.find((deck) => deck.deck_id === row.latest_deck_id)
                  return (
                    <EntrepreneurSubmissionCard
                      key={row.submission_id}
                      href={`/admin/decks/${row.latest_deck_id}/results`}
                      title={row.title}
                      track={row.track}
                      versionCount={row.branches.length}
                      latestVersionLabel={latestBranch?.branch_name}
                      statusLabel={formatVersionStatus(row.latest_status)}
                      scoreLabel={latestDeck ? scoreLabel(latestDeck) : row.latest_score === null ? 'Not scored' : row.latest_score.toFixed(2)}
                      updatedAt={new Date(row.updated_at).toLocaleDateString()}
                    />
                  )
                })
              )}
            </div>

            {/* Pagination */}
            {filteredSubmissionRows.length > 0 && (
              <div className="mt-5 flex flex-col gap-3 border-t border-[rgba(14,15,12,0.10)] pt-4 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#454745]">
                  <span>Rows</span>
                  <select
                    value={pageSize}
                    onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1) }}
                    className="h-8 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-3 text-sm font-black"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                  <span>Showing {firstItem}-{lastItem} of {filteredSubmissionRows.length}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="rounded-full font-black"
                  >
                    Previous
                  </Button>
                  <span className="rounded-full bg-[#0e0f0c] px-4 py-1.5 text-sm font-black text-white">
                    {currentPage}/{totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="rounded-full font-black"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
      </SubmissionsSection>
    </SubmissionsPageShell>
  )
}
