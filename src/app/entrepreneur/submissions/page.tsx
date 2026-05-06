'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, FileText, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { formatBranchStatus } from '@/lib/branches'
import { PageLoader } from '@/components/page-loader'

type SubmissionRow = {
  submission_id: string
  title: string
  track?: string | null
  latest_status: string
  latest_score: number | null
  updated_at: string
  branches: Array<{
    branch_id: string
    branch_name: string
    branch_order: number
    status: string
    latest_score: number | null
    created_at: string
  }>
}

export default function EntrepreneurSubmissionsPage() {
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const [rows, setRows] = useState<SubmissionRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!authorized) return

    const load = async () => {
      try {
        const response = await authFetch('/api/entrepreneur/submissions')
        if (!response.ok) throw new Error('Failed to load submissions')
        const payload = await response.json()
        setRows(payload.data || [])
      } catch {
        setRows([])
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authorized])

  const stats = useMemo(() => {
    const versionCount = rows.reduce((sum, row) => sum + row.branches.length, 0)
    const readyReports = rows.filter((row) => row.latest_score !== null).length
    return {
      submissions: rows.length,
      versions: versionCount,
      readyReports,
    }
  }, [rows])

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
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-8 text-[#0e0f0c]">
      <div className="mx-auto w-full max-w-[1680px] space-y-7">
        <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-5xl font-black tracking-normal md:text-6xl">Submissions</h1>
            <p className="mt-3 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
              Manage pitch materials, versions, scores, and reports from one place.
            </p>
          </div>
          <Link href="/entrepreneur/new-request">
            <Button>
              <Plus className="size-4" />
              New submission
            </Button>
          </Link>
        </header>

        <section className="grid gap-3 md:grid-cols-3">
          <Card>
            <CardContent className="p-5">
              <div className="text-sm font-bold text-[#454745]">Submissions</div>
              <div className="mt-2 text-4xl font-black">{stats.submissions}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <div className="text-sm font-bold text-[#454745]">Versions</div>
              <div className="mt-2 text-4xl font-black">{stats.versions}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <div className="text-sm font-bold text-[#454745]">Reports ready</div>
              <div className="mt-2 text-4xl font-black">{stats.readyReports}</div>
            </CardContent>
          </Card>
        </section>

        {rows.length === 0 ? (
          <Card className="overflow-hidden rounded-[28px]">
            <CardContent className="grid gap-4 p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
              <div>
                <h2 className="text-2xl font-black">Create your first submission</h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                  Upload the first pitch deck, then add new versions as the material changes.
                </p>
              </div>
              <Link href="/entrepreneur/new-request">
                <Button>Start</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4">
            {rows.map((row) => {
              const latestBranch = row.branches[row.branches.length - 1]
              return (
                <Link
                  key={row.submission_id}
                  href={`/entrepreneur/submissions/${row.submission_id}`}
                  className="group block"
                >
                  <Card className="overflow-hidden rounded-[28px] transition group-hover:-translate-y-0.5 group-hover:shadow-lg">
                    <CardContent className="p-0">
                      <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_170px_170px_150px_auto] lg:items-center">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="truncate text-xl font-black">{row.title}</h2>
                            {row.track ? <Badge variant="outline">{row.track}</Badge> : null}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-[#454745]">
                            <span className="inline-flex items-center gap-1">
                              <FileText className="size-4" />
                              {row.branches.length} {row.branches.length === 1 ? 'version' : 'versions'}
                            </span>
                            {latestBranch ? <span>Latest version: {latestBranch.branch_name}</span> : null}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs font-bold uppercase text-[#454745]">Latest status</div>
                          <div className="mt-1 text-sm font-black">{formatBranchStatus(row.latest_status)}</div>
                        </div>

                        <div>
                          <div className="text-xs font-bold uppercase text-[#454745]">Latest score</div>
                          <div className="mt-1 text-sm font-black">
                            {row.latest_score === null ? 'Not scored' : row.latest_score.toFixed(2)}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs font-bold uppercase text-[#454745]">Updated</div>
                          <div className="mt-1 text-sm font-black">
                            {new Date(row.updated_at).toLocaleDateString()}
                          </div>
                        </div>

                        <div className="justify-self-start lg:justify-self-end">
                          <div className="grid size-11 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
                            <ArrowUpRight className="size-5" />
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
