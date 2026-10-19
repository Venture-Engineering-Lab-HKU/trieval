'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/layout/auth-provider'
import { PageLoader } from '@/components/layout/page-loader'
import { PersonalSubmissionDirectoryScreen } from '@/components/submissions/personal/personal-submission-directory-screen'
import { readOwnSubmissionDirectory } from '@/lib/workspace/submissions/personal-directory-read'
import {
  filterOwnSubmissions,
  paginateOwnSubmissions,
  summarizeOwnSubmissionFilters,
  summarizeOwnSubmissions,
  type OwnSubmissionStatusFilter,
} from '@/lib/workspace/submissions/personal-directory-model'
import { usePersonalDirectoryRead } from '@/lib/workspace/submissions/client/use-personal-directory-read'

export default function UserSubmissionsPage() {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<OwnSubmissionStatusFilter>('all')
  const [page, setPage] = useState(0)
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const directory = usePersonalDirectoryRead({ actorId: user?.id ?? null, authLoading, readRows: readOwnSubmissionDirectory })
  const stats = useMemo(() => summarizeOwnSubmissions(directory.rows), [directory.rows])
  const filterCounts = useMemo(() => summarizeOwnSubmissionFilters(directory.rows), [directory.rows])
  const filtered = useMemo(() => filterOwnSubmissions(directory.rows, query, statusFilter), [directory.rows, query, statusFilter])
  const pagination = useMemo(() => paginateOwnSubmissions(filtered, page, 10), [filtered, page])

  useEffect(() => {
    if (authLoading) return
    if (!user) router.replace('/auth/login')
  }, [authLoading, router, user])

  if (authLoading) return <PageLoader label="Opening submissions" />
  if (!user) return null

  return <PersonalSubmissionDirectoryScreen
    rows={pagination.rows}
    stats={stats}
    readState={directory.readState}
    loadError={directory.loadError}
    onRetry={directory.retry}
    query={query}
    statusFilter={statusFilter}
    filterCounts={filterCounts}
    filteredCount={pagination.totalItems}
    currentPage={pagination.currentPage}
    totalPages={pagination.totalPages}
    firstItem={pagination.firstItem}
    lastItem={pagination.lastItem}
    onQueryChange={(value) => { setQuery(value); setPage(0) }}
    onStatusChange={(value) => { setStatusFilter(value); setPage(0) }}
    onPrevious={() => setPage(value => Math.max(0, value - 1))}
    onNext={() => setPage(value => Math.min(pagination.totalPages - 1, value + 1))}
  />
}
