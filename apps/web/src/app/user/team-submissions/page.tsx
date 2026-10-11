'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { PageLoader } from '@/components/layout/page-loader'
import { PageState } from '@/components/layout/page-state'
import { AccessibleSubmissionDirectoryScreen } from '@/components/submissions/personal/accessible-submission-directory-screen'
import { readAccessibleDeckDirectory } from '@/lib/workspace/submissions/personal-directory-read'
import { filterAccessibleDecks, summarizeAccessibleDecks } from '@/lib/workspace/submissions/personal-directory-model'
import { usePersonalDirectoryRead } from '@/lib/workspace/submissions/client/use-personal-directory-read'

const reportReadError = () => toast.error('Failed to load submissions')

export default function UserTeamSubmissionsPage() {
  const { loading: authLoading, user } = useAuth()
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const directory = usePersonalDirectoryRead({ actorId: user?.id ?? null, authLoading, readRows: readAccessibleDeckDirectory, onReadError: reportReadError })
  const filtered = useMemo(() => filterAccessibleDecks(directory.rows, query, statusFilter), [directory.rows, query, statusFilter])
  const summary = useMemo(() => summarizeAccessibleDecks(directory.rows), [directory.rows])

  if (authLoading) return <PageLoader label="Opening submissions" />
  // This route had no automatic redirect. Offer explicit sign-in without an
  // anonymous data read; the API's existing authorization remains authoritative.
  if (!user) return <PageState kind="forbidden" title="Sign in to view submissions"
    description="Sign in to open materials you submitted or can access through a team."
    action={<Button asChild><Link href="/auth/login">Sign in</Link></Button>} />

  return <AccessibleSubmissionDirectoryScreen filtered={filtered} summary={summary}
    readState={directory.readState} query={query} statusFilter={statusFilter}
    onQueryChange={setQuery} onStatusChange={setStatusFilter} onRetry={directory.retry} />
}
