'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FileText, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'
import { formatVersionName, formatVersionStatus } from '@/lib/versions/version-format'
import { fetchAdminDeckEvaluationSummaries } from '@/lib/admin-evaluation-results'

type ReviewMode = 'ai' | 'human' | 'hybrid'
type MaterialType = 'pdf' | 'video'
type SourceType = 'upload' | 'external_url'

interface DeckWithTeamAndScore {
  deck_id: string
  version: string
  branch_name?: string | null
  branch_order?: number | null
  status: string
  requested_evaluation_mode?: ReviewMode | null
  content_type?: MaterialType | null
  source_type?: SourceType | null
  created_at: string
  file_url?: string | null
  teams: { team_name: string }
  average_score?: number
  pass_rate?: string
  scale_max?: number
}

type StatusFilter = 'all' | 'uploaded' | 'assigned' | 'evaluating' | 'completed' | 'failed'
type ModeFilter = 'all' | ReviewMode

function statusTone(status: string) {
  switch (status) {
    case 'completed':
      return 'bg-[#e2f6d5] text-[#163300] border-[#c8efb1]'
    case 'evaluating':
    case 'assigned':
      return 'bg-[#fff7d6] text-[#5a4700] border-[#f0dda0]'
    case 'failed':
      return 'bg-[#fde8e8] text-[#8a1f1f] border-[#f4c7c7]'
    default:
      return 'bg-white text-[#454745] border-[rgba(14,15,12,0.12)]'
  }
}

function formatReviewMode(mode?: ReviewMode | null) {
  switch (mode) {
    case 'human':
      return 'Human review'
    case 'hybrid':
      return 'AI + human'
    case 'ai':
    default:
      return 'AI evaluation'
  }
}

function formatMaterial(contentType?: MaterialType | null, sourceType?: SourceType | null) {
  if (contentType === 'video') return sourceType === 'external_url' ? 'Video link' : 'Video file'
  return 'PDF'
}

function supportsAiAssignment(mode?: ReviewMode | null) {
  return mode === 'ai' || mode === 'hybrid' || !mode
}

function scoreLabel(deck: DeckWithTeamAndScore) {
  if (typeof deck.average_score !== 'number') return '-'
  return `${deck.average_score}/${deck.scale_max || 7}`
}

export default function SubmissionsPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const [decks, setDecks] = useState<DeckWithTeamAndScore[]>([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  useEffect(() => {
    if (!authorized) return
    void fetchSubmissions()
  }, [authorized])

  const fetchSubmissions = async () => {
    setLoading(true)
    try {
      const { data: decksData, error: decksError } = await supabase
        .from('decks')
        .select(`
          deck_id,
          version,
          branch_name,
          branch_order,
          status,
          requested_evaluation_mode,
          content_type,
          source_type,
          file_url,
          created_at,
          teams (
            team_name
          )
        `)
        .order('created_at', { ascending: false })

      if (decksError) {
        throw new Error('Failed to fetch submissions')
      }

      const scoreSummaries = await fetchAdminDeckEvaluationSummaries(
        supabase,
        (decksData || []).map((deck) => deck.deck_id)
      )

      const decksWithScores = (decksData || []).map((deck) => {
        const summary = scoreSummaries.get(deck.deck_id)
        return {
          ...deck,
          teams: Array.isArray(deck.teams) ? deck.teams[0] : deck.teams,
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
  }

  const filteredDecks = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()

    return decks.filter((deck) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        deck.teams?.team_name?.toLowerCase().includes(normalizedQuery) ||
        deck.deck_id.toLowerCase().includes(normalizedQuery) ||
        formatVersionName(deck.branch_name, deck.branch_order).toLowerCase().includes(normalizedQuery)

      const matchesStatus = statusFilter === 'all' || deck.status === statusFilter
      const matchesMode = modeFilter === 'all' || (deck.requested_evaluation_mode || 'ai') === modeFilter

      return matchesQuery && matchesStatus && matchesMode
    })
  }, [decks, modeFilter, query, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredDecks.length / pageSize))
  const startIndex = (currentPage - 1) * pageSize
  const endIndex = startIndex + pageSize
  const paginatedDecks = filteredDecks.slice(startIndex, endIndex)
  const firstItem = filteredDecks.length === 0 ? 0 : startIndex + 1
  const lastItem = filteredDecks.length === 0 ? 0 : Math.min(endIndex, filteredDecks.length)

  useEffect(() => {
    setCurrentPage(1)
  }, [modeFilter, query, statusFilter])

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const summary = useMemo(() => {
    const scored = decks.filter((deck) => typeof deck.average_score === 'number')
    const completed = decks.filter((deck) => deck.status === 'completed').length
    const inReview = decks.filter((deck) => deck.status === 'assigned' || deck.status === 'evaluating').length
    const failed = decks.filter((deck) => deck.status === 'failed').length
    const average =
      scored.length > 0
        ? (scored.reduce((sum, deck) => sum + (deck.average_score || 0), 0) / scored.length).toFixed(1)
        : '-'

    return {
      total: decks.length,
      completed,
      inReview,
      failed,
      average,
    }
  }, [decks])

  const handleBulkExport = async () => {
    setExporting(true)
    try {
      const response = await authFetch('/api/exports/evaluations')
      if (!response.ok) {
        throw new Error('Failed to export evaluations')
      }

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

  if (checking) {
    return <PageLoader label="Opening submissions" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading submissions" />
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
      <div className="mx-auto w-full max-w-[1720px] space-y-6">
        <section className="rounded-[36px] border border-[rgba(14,15,12,0.10)] bg-white p-6 md:p-8">
          <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <p className="text-sm font-black uppercase tracking-wide text-[#454745]">Admin control</p>
              <h1 className="mt-3 text-5xl font-black leading-none tracking-normal md:text-6xl">
                Submissions
              </h1>
              <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
                Track uploaded pitch files, evaluation readiness, reviewer routing, and generated reports.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={handleBulkExport}
                disabled={exporting}
                className="h-12 rounded-full px-5 font-black"
              >
                {exporting ? 'Exporting' : 'Export CSV'}
              </Button>
              <Link href="/upload">
                <Button className="h-12 rounded-full px-5 font-black">
                  Upload PDF
                </Button>
              </Link>
            </div>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ['Submissions', summary.total],
              ['Reports ready', summary.completed],
              ['In review', summary.inReview],
              ['Average score', summary.average],
              ['Needs attention', summary.failed],
            ].map(([label, value]) => (
              <div key={label} className="rounded-[22px] bg-[#f6f8f3] px-5 py-4">
                <div className="text-xs font-black uppercase tracking-wide text-[#545752]">{label}</div>
                <div className="mt-2 text-3xl font-black leading-none">{value}</div>
              </div>
            ))}
          </div>
        </section>

        <Card className="rounded-[32px] border-[rgba(14,15,12,0.10)] bg-white">
          <CardContent className="p-6 md:p-8">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <h2 className="text-3xl font-black tracking-normal">Submission list</h2>
                <p className="mt-2 text-sm font-semibold text-[#454745]">
                  Showing operational status for each uploaded version.
                </p>
              </div>

              <div className="grid gap-3 md:grid-cols-[minmax(260px,1fr)_180px_180px] xl:min-w-[760px]">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search submission or version"
                    className="h-12 rounded-full pl-11 font-semibold"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                  className="h-12 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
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
                  onChange={(event) => setModeFilter(event.target.value as ModeFilter)}
                  className="h-12 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
                >
                  <option value="all">All review types</option>
                  <option value="ai">AI evaluation</option>
                  <option value="human">Human review</option>
                  <option value="hybrid">AI + human</option>
                </select>
              </div>
            </div>

            <div className="mt-7 space-y-3">
              {paginatedDecks.length === 0 ? (
                <div className="rounded-[28px] border border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] px-6 py-14 text-center">
                  <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                    <FileText className="size-7" />
                  </div>
                  <h3 className="mt-5 text-2xl font-black">No submissions found</h3>
                  <p className="mt-2 text-sm font-semibold text-[#454745]">
                    Upload a PDF or clear filters to see existing submissions.
                  </p>
                  <Link href="/upload">
                    <Button className="mt-6 rounded-full px-6 font-black">Upload PDF</Button>
                  </Link>
                </div>
              ) : (
                paginatedDecks.map((deck) => {
                  const versionLabel = formatVersionName(deck.branch_name, deck.branch_order)
                  return (
                    <article
                      key={deck.deck_id}
                      className="grid gap-5 rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5 transition hover:border-[#9fe870] lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.85fr)_auto]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                            {versionLabel}
                          </Badge>
                          <Badge variant="outline" className={`rounded-full px-3 py-1 font-black ${statusTone(deck.status)}`}>
                            {formatVersionStatus(deck.status)}
                          </Badge>
                          <Badge variant="secondary" className="rounded-full px-3 py-1 font-black">
                            {formatMaterial(deck.content_type, deck.source_type)}
                          </Badge>
                        </div>

                        <h3 className="mt-4 truncate text-3xl font-black leading-none tracking-normal">
                          {deck.teams?.team_name || 'Untitled submission'}
                        </h3>
                        <p className="mt-3 text-sm font-semibold text-[#545752]">
                          Added {new Date(deck.created_at).toLocaleDateString()}
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
                        <div className="rounded-[20px] bg-white px-4 py-3">
                          <div className="text-xs font-black uppercase tracking-wide text-[#545752]">Review type</div>
                          <div className="mt-1 text-base font-black">{formatReviewMode(deck.requested_evaluation_mode)}</div>
                        </div>
                        <div className="rounded-[20px] bg-white px-4 py-3">
                          <div className="text-xs font-black uppercase tracking-wide text-[#545752]">Score</div>
                          <div className="mt-1 text-base font-black">{scoreLabel(deck)}</div>
                        </div>
                        <div className="rounded-[20px] bg-white px-4 py-3">
                          <div className="text-xs font-black uppercase tracking-wide text-[#545752]">Pass rate</div>
                          <div className="mt-1 text-base font-black">{deck.pass_rate || '-'}</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-start gap-2 lg:w-[260px] lg:justify-end">
                        {deck.file_url && (
                          <Button asChild variant="outline" size="sm" className="rounded-full font-black">
                            <a href={deck.file_url} target="_blank" rel="noreferrer">
                              Open
                            </a>
                          </Button>
                        )}
                        {supportsAiAssignment(deck.requested_evaluation_mode) && (
                          <Link href={`/decks/${deck.deck_id}/assign`}>
                            <Button variant="outline" size="sm" className="rounded-full font-black">
                              Assign judges
                            </Button>
                          </Link>
                        )}
                        {(deck.requested_evaluation_mode === 'human' || deck.requested_evaluation_mode === 'hybrid') && (
                          <Link href="/admin/human-assignments">
                            <Button variant="outline" size="sm" className="rounded-full font-black">
                              Human review
                            </Button>
                          </Link>
                        )}
                        <Link href={`/decks/${deck.deck_id}/results`}>
                          <Button size="sm" className="rounded-full font-black">
                            Results
                          </Button>
                        </Link>
                      </div>
                    </article>
                  )
                })
              )}
            </div>

            {filteredDecks.length > 0 && (
              <div className="mt-6 flex flex-col gap-3 border-t border-[rgba(14,15,12,0.10)] pt-5 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#454745]">
                  <span>Rows</span>
                  <select
                    value={pageSize}
                    onChange={(event) => {
                      setPageSize(Number(event.target.value))
                      setCurrentPage(1)
                    }}
                    className="h-9 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-3 text-sm font-black"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                  <span>
                    Showing {firstItem}-{lastItem} of {filteredDecks.length}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={currentPage === 1}
                    className="rounded-full font-black"
                  >
                    Previous
                  </Button>
                  <span className="rounded-full bg-[#0e0f0c] px-4 py-2 text-sm font-black text-white">
                    {currentPage}/{totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                    disabled={currentPage === totalPages}
                    className="rounded-full font-black"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
