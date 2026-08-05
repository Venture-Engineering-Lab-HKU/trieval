'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/layout/auth-provider'
import { ROLE_HOME_ROUTE } from '@/lib/auth'
import { PageLoader } from '@/components/layout/page-loader'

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

    if (profile.role === 'super_admin') {
      router.replace(ROLE_HOME_ROUTE.super_admin)
      return
    }

    if (profile.role !== 'admin') {
      router.replace(ROLE_HOME_ROUTE[profile.active_role || profile.role])
      return
    }

    router.replace(ROLE_HOME_ROUTE.admin)
  }, [loading, profile?.active_role, profile?.role, router, user])

  return <PageLoader label="Opening admin workspace" />
}
