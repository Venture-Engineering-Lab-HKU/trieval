'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonList } from '@/components/layout/page-loading-skeleton'
import {
  SubmissionCard,
  SubmissionsEmptyState,
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsStatsGrid,
} from '@/components/submissions/submissions-overview'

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
  team_context?: {
    name?: string | null
  } | null
}

export default function UserSubmissionsPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [rows, setRows] = useState<SubmissionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const response = await authFetch('/api/user/submissions')
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Failed to load submissions')
      setRows(payload.data || [])
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Failed to load submissions')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }

    void load()
  }, [authLoading, load, router, user])

  const stats = useMemo(() => {
    const versionCount = rows.reduce((sum, row) => sum + row.branches.length, 0)
    const readyReports = rows.filter((row) => row.latest_score !== null).length
    return {
      submissions: rows.length,
      versions: versionCount,
      readyReports,
    }
  }, [rows])

  if (authLoading) {
    return <PageLoader label="Opening submissions" />
  }

  if (!user) {
    return null
  }

  if (loading) {
    return (
      <PageLoadingSkeleton label="Loading submissions" statCount={3} actionCount={1}>
        <SkeletonList rows={3} />
      </PageLoadingSkeleton>
    )
  }

  return (
    <SubmissionsPageShell>
      <SubmissionsHero
        title="Submissions"
        description="Track submitted materials, evaluation progress, versions, and completed reports."
        actions={(
          <Button asChild>
            <Link href="/user/new-submission">
              <Plus className="size-4" />
              New submission
            </Link>
          </Button>
        )}
      >
        <SubmissionsStatsGrid
          items={[
            { label: 'Submissions', value: stats.submissions },
            { label: 'Versions', value: stats.versions },
            { label: 'Reports ready', value: stats.readyReports, tone: 'success' },
          ]}
        />
      </SubmissionsHero>

      {loadError ? (
        <div className="flex flex-col gap-4 rounded-[22px] border border-[#e4c86a] bg-[#fff8d9] p-4 text-[#4d3d00] sm:flex-row sm:items-center sm:justify-between" role="alert">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="text-sm font-black">Submissions could not be loaded</p>
              <p className="mt-1 text-sm font-semibold">{loadError}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" className="min-h-10 bg-white" onClick={() => void load()}>
            <RefreshCw className="size-4" />
            Try again
          </Button>
        </div>
      ) : null}

      <div className="space-y-4">
        {!loadError && rows.length === 0 ? (
          <SubmissionsEmptyState
            title="Create your first submission"
            description="Submit a document, image, video, or link, then compare new versions as the material changes."
            action={(
              <Button asChild>
                <Link href="/user/new-submission">New submission</Link>
              </Button>
            )}
          />
        ) : (
          <div className="grid gap-4">
            {rows.map((row) => {
              const latestBranch = row.branches[row.branches.length - 1]
              return (
                <SubmissionCard
                  key={row.submission_id}
                  href={`/user/submissions/${row.submission_id}`}
                  title={row.title}
                  track={row.track}
                  versionCount={row.branches.length}
                  latestVersionLabel={latestBranch?.branch_name}
                  statusLabel={formatBranchStatus(row.latest_status)}
                  scoreLabel={row.latest_score === null ? 'Not scored' : row.latest_score.toFixed(2)}
                  updatedAt={new Date(row.updated_at).toLocaleDateString()}
                  contextLabel={row.team_context?.name ? `Team: ${row.team_context.name}` : 'Independent'}
                />
              )
            })}
          </div>
        )}
      </div>
    </SubmissionsPageShell>
  )
}
