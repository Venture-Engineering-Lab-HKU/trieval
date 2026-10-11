'use client'

import { useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/layout/auth-provider'
import { PageLoader } from '@/components/layout/page-loader'
import { PersonalSubmissionDirectoryScreen } from '@/components/submissions/personal/personal-submission-directory-screen'
import { readOwnSubmissionDirectory } from '@/lib/workspace/submissions/personal-directory-read'
import { summarizeOwnSubmissions } from '@/lib/workspace/submissions/personal-directory-model'
import { usePersonalDirectoryRead } from '@/lib/workspace/submissions/client/use-personal-directory-read'

export default function UserSubmissionsPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const directory = usePersonalDirectoryRead({ actorId: user?.id ?? null, authLoading, readRows: readOwnSubmissionDirectory })
  const stats = useMemo(() => summarizeOwnSubmissions(directory.rows), [directory.rows])

  useEffect(() => {
    if (authLoading) return
    if (!user) router.replace('/auth/login')
  }, [authLoading, router, user])

  if (authLoading) return <PageLoader label="Opening submissions" />
  if (!user) return null

  return <PersonalSubmissionDirectoryScreen rows={directory.rows} stats={stats}
    readState={directory.readState} loadError={directory.loadError} onRetry={directory.retry} />
}
