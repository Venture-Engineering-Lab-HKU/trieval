'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ClipboardCheck, Plus, UserCheck, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/auth-provider'
import { authFetch } from '@/lib/api-client'
import { formatBranchStatus } from '@/lib/branches'
import { PageLoader } from '@/components/page-loader'
import {
  EntrepreneurSubmissionCard,
  SubmissionsEmptyState,
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsSection,
  SubmissionsStatsGrid,
} from '@/components/submissions-overview'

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
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }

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
  }, [authLoading, router, user])

  const stats = useMemo(() => {
    return {
      submissions: submissions.length,
      versions: submissions.reduce((sum, item) => sum + item.branches.length, 0),
      reports: submissions.filter((item) => item.latest_score !== null).length,
    }
  }, [submissions])

  if (authLoading) {
    return <PageLoader label="Opening workspace" />
  }

  if (!user) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading workspace" />
  }

  return (
    <SubmissionsPageShell>
      <SubmissionsHero
        title="Pitch workspace"
        description="Track pitch submissions, versions, scores, reports, and evaluation progress without losing which deck was reviewed."
        actions={(
          <div className="flex flex-wrap gap-3">
            <Link href="/entrepreneur/new-request">
              <Button>
                <Plus className="size-4" />
                New submission
              </Button>
            </Link>
            <Link href="/team-admin/members">
              <Button variant="outline">
                <UsersRound className="size-4" />
                Teams
              </Button>
            </Link>
            <Link href="/team-admin/human-assignments">
              <Button variant="outline">
                <UserCheck className="size-4" />
                Human review
              </Button>
            </Link>
            <Link href="/evaluator">
              <Button variant="outline">
                <ClipboardCheck className="size-4" />
                My reviews
              </Button>
            </Link>
          </div>
        )}
      >
        <SubmissionsStatsGrid
          items={[
            { label: 'Submissions', value: stats.submissions },
            { label: 'Versions', value: stats.versions },
            { label: 'Reports ready', value: stats.reports, tone: 'success' },
          ]}
        />
      </SubmissionsHero>

      <SubmissionsSection
        title="Recent submissions"
        actions={(
          <Link href="/entrepreneur/submissions">
            <Button variant="outline">View all</Button>
          </Link>
        )}
      >

          {submissions.length === 0 ? (
            <SubmissionsEmptyState
              title="No submissions yet"
              description="Start by uploading the first pitch deck. You can add new versions later."
              action={(
                <Link href="/entrepreneur/new-request" className="inline-flex">
                  <Button>Create submission</Button>
                </Link>
              )}
            />
          ) : (
            <div className="grid gap-4">
              {submissions.slice(0, 5).map((submission) => (
                <EntrepreneurSubmissionCard
                  key={submission.submission_id}
                  href={`/entrepreneur/submissions/${submission.submission_id}`}
                  title={submission.title}
                  track={submission.track}
                  versionCount={submission.branches.length}
                  latestVersionLabel={submission.branches[submission.branches.length - 1]?.branch_name}
                  statusLabel={formatBranchStatus(submission.latest_status)}
                  scoreLabel={submission.latest_score === null ? 'Not scored' : submission.latest_score.toFixed(2)}
                  updatedAt={new Date(submission.updated_at).toLocaleDateString()}
                />
              ))}
            </div>
          )}
      </SubmissionsSection>
    </SubmissionsPageShell>
  )
}
