'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { normalizeAppRole, normalizeRoles, type Profile } from '@/lib/auth'
import { primeAuthSession } from '@/lib/api-client'

type AuthState = {
  loading: boolean
  user: User | null
  session: Session | null
  profile: Profile | null
  profileError: string | null
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

async function fetchProfile(userId: string): Promise<{ profile: Profile | null; error: string | null }> {
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, role, roles, active_role, full_name, organization, expertise, is_active')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    return {
      profile: null,
      error: error.message,
    }
  }

  if (!data) {
    return {
      profile: null,
      error: 'No profile found for this user. Run phase3 role/auth SQL migration first.',
    }
  }

  const legacyRole = normalizeAppRole(data.role)
  const roles = legacyRole === 'super_admin' || legacyRole === 'admin'
    ? ['super_admin' as const]
    : normalizeRoles(data.roles, data.role)
  const activeRole = legacyRole === 'super_admin' || legacyRole === 'admin'
    ? 'super_admin'
    : roles.includes(normalizeAppRole(data.active_role))
      ? normalizeAppRole(data.active_role)
      : roles[0]

  return {
    profile: {
      ...data,
      role: legacyRole,
      roles,
      active_role: activeRole,
    },
    error: null,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)

  const refreshProfile = useCallback(async () => {
    if (!user?.id) {
      setProfile(null)
      setProfileError(null)
      return
    }

    const { profile: nextProfile, error } = await fetchProfile(user.id)
    setProfile(nextProfile)
    setProfileError(error)
  }, [user?.id])

  useEffect(() => {
    let mounted = true

    const loadProfile = async (userId: string) => {
      const profileResult = await fetchProfile(userId)
      if (!mounted) return
      setProfile(profileResult.profile)
      setProfileError(profileResult.error)
    }

    const init = async () => {
      try {
        const { data } = await supabase.auth.getSession()
        if (!mounted) return

        const nextSession = data.session
        const nextUser = nextSession?.user ?? null
        primeAuthSession(nextSession)
        setSession(nextSession)
        setUser(nextUser)

        if (nextUser?.id) {
          void loadProfile(nextUser.id)
        } else {
          setProfile(null)
          setProfileError(null)
        }
      } catch (error) {
        if (!mounted) return
        console.error('Auth initialization failed:', error)
        setProfileError('Unable to load authentication state.')
      } finally {
        if (!mounted) return
        setLoading(false)
      }
    }

    init()

    const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return
      const nextUser = nextSession?.user ?? null

      primeAuthSession(nextSession)
      setSession(nextSession)
      setUser(nextUser)

      if (!nextUser?.id) {
        setProfile(null)
        setProfileError(null)
        return
      }

      void loadProfile(nextUser.id)
    })

    return () => {
      mounted = false
      authListener.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      loading,
      user,
      session,
      profile,
      profileError,
      refreshProfile,
    }),
    [loading, profile, profileError, refreshProfile, session, user]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
