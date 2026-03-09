'use client'

import { useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/auth-provider'
import type { AppRole } from '@/lib/auth'
import { ROLE_HOME_ROUTE } from '@/lib/auth'

type RoleGateState = {
  checking: boolean
  authorized: boolean
}

export function useRequireRole(allowedRoles: AppRole[]): RoleGateState {
  const router = useRouter()
  const { loading, user, profile, profileError } = useAuth()

  const authorized = useMemo(() => {
    if (!user || !profile?.role) return false
    return allowedRoles.includes(profile.role)
  }, [allowedRoles, profile?.role, user])

  useEffect(() => {
    if (loading) return

    if (!user) {
      router.replace('/auth/login')
      return
    }

    if (!profile?.role) {
      return
    }

    if (profileError) {
      return
    }

    if (!allowedRoles.includes(profile.role)) {
      router.replace(ROLE_HOME_ROUTE[profile.role])
    }
  }, [allowedRoles, loading, profile?.role, profileError, router, user])

  return {
    checking: loading,
    authorized,
  }
}
