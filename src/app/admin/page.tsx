'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/auth-provider'
import { ROLE_HOME_ROUTE } from '@/lib/auth'
import { PageLoader } from '@/components/page-loader'

export default function AdminHomePage() {
  const router = useRouter()
  const { loading, user, profile } = useAuth()

  useEffect(() => {
    if (loading) return

    if (!user) {
      router.replace('/auth/login')
      return
    }

    if (!profile?.role) return

    if (profile.role !== 'admin') {
      router.replace(ROLE_HOME_ROUTE[profile.role])
      return
    }

    router.replace('/upload')
  }, [loading, profile?.role, router, user])

  return <PageLoader label="Opening admin workspace" />
}
