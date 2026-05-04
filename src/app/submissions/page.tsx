'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { toast } from 'sonner'
import { useRequireRole } from '@/hooks/use-require-role'

interface DeckWithTeamAndScore {
  deck_id: string
  version: string
  status: string
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
  created_at: string
  file_url?: string
  teams: { team_name: string }
  average_score?: number
  pass_rate?: string
  scale_max?: number
}

export default function SubmissionsPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const [decks, setDecks] = useState<DeckWithTeamAndScore[]>([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const totalDecks = decks.length
  const totalPages = Math.max(1, Math.ceil(totalDecks / pageSize))
  const startIndex = (currentPage - 1) * pageSize
  const endIndex = startIndex + pageSize
  const paginatedDecks = decks.slice(startIndex, endIndex)
  const firstItem = totalDecks === 0 ? 0 : startIndex + 1
  const lastItem = totalDecks === 0 ? 0 : Math.min(endIndex, totalDecks)

  useEffect(() => {
    if (!authorized) return
    fetchSubmissions()
  }, [authorized])

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const fetchSubmissions = async () => {
    try {
      // Fetch all decks with team info
      const { data: decksData, error: decksError } = await supabase
        .from('decks')
        .select(`
          deck_id,
          version,
          status,
          requested_evaluation_mode,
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

      // Fetch evaluation scores for each deck
      const decksWithScores = await Promise.all(
        (decksData || []).map(async (deck) => {
          const { data: evaluations } = await supabase
            .from('evaluations')
            .select(`
              overall_score,
              pass_fail,
              metrics_config,
              assignments!inner (
                deck_id
              )
            `)
            .eq('assignments.deck_id', deck.deck_id)

          let average_score: number | undefined
          let pass_rate: string | undefined
          let scale_max: number | undefined

          if (evaluations && evaluations.length > 0) {
            const totalScore = evaluations.reduce((sum, evaluation) => sum + evaluation.overall_score, 0)
            average_score = Number((totalScore / evaluations.length).toFixed(2))
            const passes = evaluations.filter(evaluation => evaluation.pass_fail).length
            pass_rate = `${passes}/${evaluations.length}`

            const firstMetrics = evaluations[0]?.metrics_config
            if (Array.isArray(firstMetrics) && firstMetrics.length > 0) {
              scale_max = Math.max(...firstMetrics.map((m: { max_score?: number }) => m?.max_score ?? 7), 7)
            } else {
              scale_max = 7
            }
          }

          return {
            ...deck,
            teams: Array.isArray(deck.teams) ? deck.teams[0] : deck.teams,
            file_url: deck.file_url,
            average_score,
            pass_rate,
            scale_max
          }
        })  
      )

      setDecks(decksWithScores)
      setCurrentPage(1)
    } catch (error) {
      console.error('Error fetching submissions:', error)
      toast.error('Failed to load submissions')
    } finally {
      setLoading(false)
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'uploaded': return 'secondary'
      case 'assigned': return 'outline'
      case 'evaluating': return 'destructive'
      case 'completed': return 'default'
      case 'failed': return 'destructive'
      default: return 'secondary'
    }
  }

  const supportsAiAssignment = (mode?: 'ai' | 'human' | 'hybrid') =>
    mode === 'ai' || mode === 'hybrid' || !mode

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
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading...</div>
  }

  return (
    <div className="trieval-page">
      <div className="mx-auto w-full max-w-[96vw] xl:max-w-[1500px]">
        <div className="mb-8">
          <p className="trieval-pill">Admin Review</p>
          <h1 className="trieval-display mt-4 text-5xl sm:text-6xl">All submissions</h1>
          <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
            Track and manage all pitch deck submissions and evaluations
          </p>
        </div>

        <Card>
          <CardHeader className="border-b border-[rgba(14,15,12,0.12)] bg-white py-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <CardTitle>Submissions overview</CardTitle>
              <div className="flex items-center gap-2">
                <Button
                  onClick={handleBulkExport}
                  variant="outline"
                  disabled={exporting}
                  className="border-[#163300] text-[#163300]"
                >
                  {exporting ? 'Exporting...' : 'Bulk Export CSV'}
                </Button>
                <Link href="/upload">
                  <Button
                    className="font-semibold"
                  >
                    Upload New Deck
                  </Button>
                </Link>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
          {decks.length === 0 ? (
            <div className="text-center py-12 px-6">
              <p className="text-gray-600 mb-6">No submissions yet.</p>
              <Link href="/upload">
                <Button
                  className="font-semibold px-6 py-3"
                >
                  Upload Your First Deck
                </Button>
              </Link>
            </div>
          ) : (
            <>
            <Table className="min-w-[1120px]">
              <TableHeader>
              <TableRow className="bg-[#0e0f0c] hover:bg-[#0e0f0c]">
                  <TableHead className="text-white">Team</TableHead>
                  <TableHead className="text-white">Version</TableHead>
                  <TableHead className="text-white">Requested Mode</TableHead>
                  <TableHead className="text-white">Status</TableHead>
                  <TableHead className="text-white">Avg Score</TableHead>
                  <TableHead className="text-white">Pass Rate</TableHead>
                  <TableHead className="text-white">Date</TableHead>
                  <TableHead className="text-white">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedDecks.map((deck) => (
                  <TableRow key={deck.deck_id}>
                    <TableCell className="font-medium py-3">
                      {deck.teams.team_name}
                    </TableCell>
                    <TableCell className="py-3">
                      <Badge variant="outline">{deck.version}</Badge>
                    </TableCell>
                    <TableCell className="py-3">
                      <Badge variant="secondary">
                        {deck.requested_evaluation_mode || 'ai'}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-3">
                      <Badge variant={getStatusColor(deck.status)}>
                        {deck.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-3">
                      {deck.average_score ? `${deck.average_score}/${deck.scale_max || 7}` : '-'}
                    </TableCell>
                    <TableCell className="py-3">
                      {deck.pass_rate || '-'}
                    </TableCell>
                    <TableCell className="py-3">
                      {new Date(deck.created_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="py-3">
                      <div className="flex flex-wrap gap-2">
                        {deck.file_url && (
                          <Button
                            asChild
                            size="sm"
                            variant="secondary"
                            className="border-[#163300] bg-white text-[#163300]"
                          >
                            <a href={deck.file_url} target="_blank" rel="noreferrer">
                              View Deck
                            </a>
                          </Button>
                        )}
                        {supportsAiAssignment(deck.requested_evaluation_mode) && (
                          <Link href={`/decks/${deck.deck_id}/assign`}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-[#163300] text-[#163300]"
                            >
                              Assign AI
                            </Button>
                          </Link>
                        )}
                        {(deck.requested_evaluation_mode === 'human' || deck.requested_evaluation_mode === 'hybrid') && (
                          <Link href={`/admin/human-assignments`}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-[#163300] text-[#163300]"
                            >
                              Assign Human
                            </Button>
                          </Link>
                        )}
                        <Link href={`/decks/${deck.deck_id}/results`}>
                          <Button
                            size="sm"
                            className="font-medium"
                          >
                            View Results
                          </Button>
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex flex-col gap-3 border-t border-[rgba(14,15,12,0.12)] bg-white px-4 py-3 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <span>Rows per page</span>
                <select
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value))
                    setCurrentPage(1)
                  }}
                  className="h-8 rounded-md border border-gray-300 bg-white px-2 text-sm"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
                <span>
                  Showing {firstItem}-{lastItem} of {totalDecks}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                  disabled={currentPage === 1}
                  className="border-[#163300] text-[#163300]"
                >
                  Previous
                </Button>
                {Array.from({ length: totalPages }, (_, index) => index + 1)
                  .filter((page) => {
                    if (totalPages <= 7) return true
                    if (page === 1 || page === totalPages) return true
                    return Math.abs(page - currentPage) <= 1
                  })
                  .map((page, index, pages) => {
                    const previous = pages[index - 1]
                    const showGap = previous && page - previous > 1
                    return (
                      <div key={page} className="flex items-center gap-1">
                        {showGap && <span className="px-1 text-gray-500">...</span>}
                        <Button
                          size="sm"
                          variant={page === currentPage ? 'default' : 'outline'}
                          onClick={() => setCurrentPage(page)}
                          className={
                            page === currentPage
                              ? 'bg-[#0e0f0c] text-white'
                              : 'border-[#163300] text-[#163300]'
                          }
                        >
                          {page}
                        </Button>
                      </div>
                    )
                  })}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                  disabled={currentPage === totalPages}
                  className="border-[#163300] text-[#163300]"
                >
                  Next
                </Button>
              </div>
            </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
    </div>
  )
}
