'use client'

import { useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/layout/auth-provider'
import type { AppRole } from '@/lib/auth'
import { profileHasRole, ROLE_HOME_ROUTE } from '@/lib/auth'

type RoleGateState = {
  checking: boolean
  authorized: boolean
}

export function useRequireRole(allowedRoles: AppRole[]): RoleGateState {
  const router = useRouter()
  const { loading, user, profile, profileError } = useAuth()

  const authorized = useMemo(() => {
    if (loading || profileError || !user || !profile?.role || profile.user_id !== user.id || profile.is_active !== true) return false
    return allowedRoles.some((role) => profileHasRole(profile, role))
  }, [allowedRoles, loading, profile, profileError, user])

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

    if (!allowedRoles.some((role) => profileHasRole(profile, role))) {
      router.replace(ROLE_HOME_ROUTE[profile.role === 'super_admin' ? 'super_admin' : profile.active_role || profile.role])
    }
  }, [allowedRoles, loading, profile, profileError, router, user])

  return {
    checking: loading,
    authorized,
  }
}
