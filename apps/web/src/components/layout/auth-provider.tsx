'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
  try {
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
    if (data.user_id !== userId || data.is_active !== true) {
      return { profile: null, error: 'Account permissions are inactive or do not match this session.' }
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
  } catch {
    return { profile: null, error: 'Unable to load account permissions. Retry the profile read.' }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const currentUserRef = useRef<User | null>(null)
  const profileUserIdRef = useRef<string | null>(null)
  const profileReadRef = useRef(0)
  const sessionEventRef = useRef(0)
  const mountedRef = useRef(false)

  const refreshProfile = useCallback(async () => {
    if (!mountedRef.current) return
    if (!user?.id || currentUserRef.current?.id !== user.id) {
      if (currentUserRef.current) return
      setProfile(null)
      setProfileError(null)
      profileUserIdRef.current = null
      return
    }

    const read = ++profileReadRef.current
    const sessionEvent = sessionEventRef.current
    const { profile: nextProfile, error } = await fetchProfile(user.id)
    if (!mountedRef.current || read !== profileReadRef.current || sessionEvent !== sessionEventRef.current || currentUserRef.current?.id !== user.id) return
    profileUserIdRef.current = user.id
    setProfile(nextProfile)
    setProfileError(error)
  }, [user?.id])

  useEffect(() => {
    let mounted = true
    mountedRef.current = true

    const applyUser = (nextUser: User | null) => {
      const currentUser = currentUserRef.current
      currentUserRef.current = nextUser

      if (currentUser?.id !== nextUser?.id) {
        profileReadRef.current += 1
        profileUserIdRef.current = null
        setProfile(null)
        setProfileError(null)
      }

      if (!currentUser && !nextUser) return
      if (currentUser?.id === nextUser?.id && currentUser?.email === nextUser?.email) return

      setUser(nextUser)
    }

    const loadProfile = async (userId: string, force = false) => {
      if (!force && profileUserIdRef.current === userId) return

      const read = ++profileReadRef.current
      const sessionEvent = sessionEventRef.current
      const profileResult = await fetchProfile(userId)
      if (!mounted || read !== profileReadRef.current || sessionEvent !== sessionEventRef.current || currentUserRef.current?.id !== userId) return
      profileUserIdRef.current = userId
      setProfile(profileResult.profile)
      setProfileError(profileResult.error)
    }

    const init = async () => {
      const sessionEvent = sessionEventRef.current
      try {
        const { data } = await supabase.auth.getSession()
        if (!mounted || sessionEvent !== sessionEventRef.current) return

        const nextSession = data.session
        const nextUser = nextSession?.user ?? null
        primeAuthSession(nextSession)
        setSession(nextSession)
        applyUser(nextUser)

        if (nextUser?.id) {
          void loadProfile(nextUser.id)
        } else {
          profileUserIdRef.current = null
          setProfile(null)
          setProfileError(null)
        }
      } catch (error) {
        if (!mounted || sessionEvent !== sessionEventRef.current) return
        console.error('Auth initialization failed:', error)
        setProfileError('Unable to load authentication state.')
      } finally {
        if (!mounted) return
        setLoading(false)
      }
    }

    init()

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return
      sessionEventRef.current += 1
      setLoading(false)
      const nextUser = nextSession?.user ?? null

      primeAuthSession(nextSession)
      setSession(nextSession)
      applyUser(nextUser)

      if (!nextUser?.id) {
        profileUserIdRef.current = null
        setProfile(null)
        setProfileError(null)
        return
      }

      void loadProfile(nextUser.id, _event === 'USER_UPDATED')
    })

    return () => {
      mounted = false
      mountedRef.current = false
      profileReadRef.current += 1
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
