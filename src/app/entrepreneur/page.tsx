'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, FileText, Plus } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
    status: string
    latest_score: number | null
  }>
}

export default function EntrepreneurPage() {
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!authorized) return

    const load = async () => {
      try {
        const response = await authFetch('/api/entrepreneur/submissions')
        if (!response.ok) throw new Error('Failed to load submissions')
        const payload = await response.json()
        setSubmissions(payload.data || [])
      } catch {
        setSubmissions([])
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authorized])

  const stats = useMemo(() => {
    return {
      submissions: submissions.length,
      versions: submissions.reduce((sum, item) => sum + item.branches.length, 0),
      reports: submissions.filter((item) => item.latest_score !== null).length,
    }
  }, [submissions])

  if (checking) {
    return <PageLoader label="Opening workspace" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading workspace" />
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-8 text-[#0e0f0c]">
      <div className="mx-auto w-full max-w-[1680px] space-y-7">
        <section className="grid gap-5 rounded-[32px] border border-[rgba(14,15,12,0.12)] bg-white p-6 shadow-[rgba(14,15,12,0.08)_0_0_0_1px] md:grid-cols-[minmax(0,1fr)_auto] md:items-end md:p-8">
          <div>
            <h1 className="text-5xl font-black leading-[0.9] tracking-normal md:text-6xl">
              Pitch workspace
            </h1>
            <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#454745]">
              Track pitch submissions, versions, scores, reports, and evaluation progress without losing which deck was reviewed.
            </p>
          </div>
          <Link href="/entrepreneur/new-request">
            <Button>
              <Plus className="size-4" />
              New submission
            </Button>
          </Link>
        </section>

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
              <div className="mt-2 text-4xl font-black">{stats.reports}</div>
            </CardContent>
          </Card>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-2xl font-black">Recent submissions</h2>
            <Link href="/entrepreneur/submissions">
              <Button variant="outline">View all</Button>
            </Link>
          </div>

          {submissions.length === 0 ? (
            <Card className="rounded-[28px]">
              <CardContent className="p-8">
                <h3 className="text-xl font-black">No submissions yet</h3>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                  Start by uploading the first pitch deck. You can add new versions later.
                </p>
                <Link href="/entrepreneur/new-request" className="mt-5 inline-flex">
                  <Button>Create submission</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {submissions.slice(0, 5).map((submission) => (
                <Link
                  key={submission.submission_id}
                  href={`/entrepreneur/submissions/${submission.submission_id}`}
                  className="group block"
                >
                  <Card className="rounded-[28px] transition group-hover:-translate-y-0.5 group-hover:shadow-lg">
                    <CardContent className="grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_150px_150px_auto] md:items-center">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-xl font-black">{submission.title}</h3>
                          {submission.track ? <Badge variant="outline">{submission.track}</Badge> : null}
                        </div>
                        <div className="mt-2 flex items-center gap-2 text-sm font-semibold text-[#454745]">
                          <FileText className="size-4" />
                          {submission.branches.length} {submission.branches.length === 1 ? 'version' : 'versions'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-bold uppercase text-[#454745]">Status</div>
                        <div className="mt-1 text-sm font-black">{formatBranchStatus(submission.latest_status)}</div>
                      </div>
                      <div>
                        <div className="text-xs font-bold uppercase text-[#454745]">Latest score</div>
                        <div className="mt-1 text-sm font-black">
                          {submission.latest_score === null ? 'Not scored' : submission.latest_score.toFixed(2)}
                        </div>
                      </div>
                      <div className="grid size-11 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
                        <ArrowUpRight className="size-5" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
