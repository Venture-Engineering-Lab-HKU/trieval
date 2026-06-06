'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/auth-provider'
import { PageLoader } from '@/components/page-loader'

export default function TeamAdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { loading, user } = useAuth()

  useEffect(() => {
    if (!loading && !user) router.replace('/auth/login')
  }, [loading, router, user])

  if (loading) return <PageLoader label="Loading your workspace" />
  if (!user) return null

  return <>{children}</>
}
