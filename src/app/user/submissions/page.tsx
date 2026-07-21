'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonList } from '@/components/layout/page-loading-skeleton'
import {
  EntrepreneurSubmissionCard,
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
}

export default function UserSubmissionsPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [rows, setRows] = useState<SubmissionRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }

    const load = async () => {
      try {
        const response = await authFetch('/api/user/submissions')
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
  }, [authLoading, router, user])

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
        description="Manage pitch materials, versions, scores, and reports from one place."
        actions={(
          <Link href="/user/new-submission">
            <Button>
              <Plus className="size-4" />
              New submission
            </Button>
          </Link>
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

      <div className="space-y-4">
        {rows.length === 0 ? (
          <SubmissionsEmptyState
            title="Create your first submission"
            description="Upload the first pitch deck, then add new versions as the material changes."
            action={(
              <Link href="/user/new-submission">
                <Button>Start</Button>
              </Link>
            )}
          />
        ) : (
          <div className="grid gap-4">
            {rows.map((row) => {
              const latestBranch = row.branches[row.branches.length - 1]
              return (
                <EntrepreneurSubmissionCard
                  key={row.submission_id}
                  href={`/user/submissions/${row.submission_id}`}
                  title={row.title}
                  track={row.track}
                  versionCount={row.branches.length}
                  latestVersionLabel={latestBranch?.branch_name}
                  statusLabel={formatBranchStatus(row.latest_status)}
                  scoreLabel={row.latest_score === null ? 'Not scored' : row.latest_score.toFixed(2)}
                  updatedAt={new Date(row.updated_at).toLocaleDateString()}
                />
              )
            })}
          </div>
        )}
      </div>
    </SubmissionsPageShell>
  )
}
